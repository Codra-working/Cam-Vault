const { pathToFileURL } = require('node:url');
const ts = require('typescript');

function isModuleUrl(node) {
  return ts.isPropertyAccessExpression(node)
    && node.name.text === 'url'
    && ts.isMetaProperty(node.expression)
    && node.expression.keywordToken === ts.SyntaxKind.ImportKeyword;
}

// CommonJS에서 기본 제공하는 변수의 중복 선언 검사
function duplicatesBinding(statement) {
  if (!ts.isVariableStatement(statement)) return false;

  const list = statement.declarationList;

  if (!(list.flags & ts.NodeFlags.Const)
    || list.declarations.length !== 1) return false;

  const { name, initializer } = list.declarations[0];

  if (!ts.isIdentifier(name)
    || !initializer
    || !ts.isCallExpression(initializer)) return false;

  const { expression, arguments: args } = initializer;

  if (!ts.isIdentifier(expression) || args.length !== 1) return false;

  if (name.text === '__dirname' && expression.text === 'dirname') {
    return ts.isIdentifier(args[0]) && args[0].text === '__filename';
  }

  if (!isModuleUrl(args[0])) return false;

  return (name.text === 'require' && expression.text === 'createRequire')
    || (name.text === '__filename' && expression.text === 'fileURLToPath')
    || (name.text === '__dirname' && expression.text === 'getDirname');
}

// 커스텀 AST Transformer
function rewriteMetadata(context) {
  return (source) => {
    const url = pathToFileURL(source.fileName).href;

    function visit(node) {
      // import.meta.url을 실제 파일 URL로 치환
      if (isModuleUrl(node)) {
        return context.factory.createStringLiteral(url);
      }

      return ts.visitEachChild(node, visit, context);
    }

    // require, __filename, __dirname 중복 선언 제거
    const statements = source.statements.filter(
      (statement) => !duplicatesBinding(statement),
    );

    return ts.visitEachChild(
      context.factory.updateSourceFile(source, statements),
      visit,
      context,
    );
  };
}

// Jest Transformer
module.exports = {
  process(source, filename) {
    const result = ts.transpileModule(source, {
      fileName: filename,

      compilerOptions: {
        allowJs: true,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2021,
        esModuleInterop: true,
        sourceMap: true,
        inlineSources: true,
      },

      transformers: {
        before: [rewriteMetadata],
      },
    });

    const map = JSON.parse(result.sourceMapText);
    map.sources = [filename];

    return {
      code: result.outputText,
      map,
    };
  },
};
