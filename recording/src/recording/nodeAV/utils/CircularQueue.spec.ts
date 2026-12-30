// AI-generated: 이 파일의 테스트 코드는 OpenAI Codex가 작성했습니다.
import CircularQueue from './CircularQueue';

describe('CircularQueue', () => {
  it('starts empty and remains usable after an empty dequeue', () => {
    const queue = new CircularQueue<number>(2);

    expect(queue.isEmpty()).toBe(true);
    expect(queue.isFull()).toBe(false);
    expect(queue.dequeue()).toBeUndefined();
    expect(queue.isEmpty()).toBe(true);
    expect(queue.enqueue(7)).toBe(7);
    expect(queue.dequeue()).toBe(7);
  });

  it('rejects overflow without overwriting queued values', () => {
    const queue = new CircularQueue<number>(3);
    [1, 2, 3].forEach((value) => expect(queue.enqueue(value)).toBe(value));

    expect(queue.isFull()).toBe(true);
    expect(queue.isEmpty()).toBe(false);
    expect(queue.enqueue(4)).toBeUndefined();
    expect([queue.dequeue(), queue.dequeue(), queue.dequeue()]).toEqual([1, 2, 3]);
    expect(queue.isEmpty()).toBe(true);
    expect(queue.isFull()).toBe(false);
    expect(queue.dequeue()).toBeUndefined();
  });

  it('preserves FIFO order when both cursors wrap around', () => {
    const queue = new CircularQueue<number>(3);
    [1, 2, 3].forEach((value) => queue.enqueue(value));
    expect(queue.dequeue()).toBe(1);
    expect(queue.dequeue()).toBe(2);
    expect(queue.isFull()).toBe(false);

    expect(queue.enqueue(4)).toBe(4);
    expect(queue.enqueue(5)).toBe(5);
    expect(queue.isFull()).toBe(true);
    expect([queue.dequeue(), queue.dequeue(), queue.dequeue()]).toEqual([3, 4, 5]);
    expect(queue.isEmpty()).toBe(true);

    expect(queue.enqueue(6)).toBe(6);
    expect(queue.dequeue()).toBe(6);
    expect(queue.isEmpty()).toBe(true);
  });

  it('supports repeated full and empty transitions with a capacity of one', () => {
    const queue = new CircularQueue<number>(1);
    for (const value of [10, 20, 30]) {
      expect(queue.enqueue(value)).toBe(value);
      expect(queue.isFull()).toBe(true);
      expect(queue.enqueue(99)).toBeUndefined();
      expect(queue.dequeue()).toBe(value);
      expect(queue.isFull()).toBe(false);
      expect(queue.isEmpty()).toBe(true);
    }
  });

  it('treats falsy values as queued items', () => {
    const queue = new CircularQueue<number | string | boolean | null>(4);
    const values = [0, '', false, null];
    values.forEach((value) => expect(queue.enqueue(value)).toBe(value));

    expect(queue.isFull()).toBe(true);
    values.forEach((value) => {
      expect(queue.isEmpty()).toBe(false);
      expect(queue.dequeue()).toBe(value);
    });
    expect(queue.isEmpty()).toBe(true);
  });
});
