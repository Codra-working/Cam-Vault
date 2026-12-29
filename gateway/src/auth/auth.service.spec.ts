// AI-generated: 이 파일의 테스트 코드는 OpenAI Codex가 작성했습니다.
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import AuthService from './auth.service.ts';
import { UsersService } from '../users/users.service.ts';

describe('AuthService.signIn', () => {
  const user = { userID: 42, username: 'camera-admin', password: 'test-password' };
  let moduleRef: TestingModule;
  let service: AuthService;
  let findOne: jest.MockedFunction<UsersService['findOne']>;
  let signAsync: jest.Mock<JwtService['signAsync']>;

  beforeEach(async () => {
    findOne = jest.fn<UsersService['findOne']>().mockResolvedValue(user);
    signAsync = jest.fn<JwtService['signAsync']>().mockResolvedValue('signed-token');
    moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: { findOne } },
        { provide: JwtService, useValue: { signAsync } },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('returns an access token with only the user ID and username in its payload', async () => {
    await expect(service.signIn(user.username, user.password)).resolves.toEqual({
      access_token: 'signed-token',
    });
    expect(findOne).toHaveBeenCalledTimes(1);
    expect(findOne).toHaveBeenCalledWith(user.username);
    expect(signAsync).toHaveBeenCalledTimes(1);
    expect(signAsync).toHaveBeenCalledWith({ sub: user.userID, username: user.username });
  });

  it('rejects an unknown user without signing a token', async () => {
    findOne.mockResolvedValue(undefined);

    await expect(service.signIn('unknown-user', user.password))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it.each(['wrong-password', ''])('rejects the invalid password %p without signing a token', async (password) => {
    await expect(service.signIn(user.username, password))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('propagates a user lookup failure without signing a token', async () => {
    const error = new Error('user lookup failed');
    findOne.mockRejectedValue(error);

    await expect(service.signIn(user.username, user.password)).rejects.toBe(error);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('propagates a token signing failure', async () => {
    const error = new Error('token signing failed');
    signAsync.mockRejectedValue(error);

    await expect(service.signIn(user.username, user.password)).rejects.toBe(error);
  });
});
