import Observable from '../../src/observable/Observable';
import ObservableEvent from '../../src/observable/ObservableEvent';

describe('ObservableEvent', () => {

  it('stores the event name', () => {
    expect(new ObservableEvent('change').eventName).toBe('change');
  });

  it('registers, fires and unregisters callbacks', () => {
    const event = new ObservableEvent('change');
    const cb1 = jest.fn();
    const cb2 = jest.fn();

    event.registerCallback(cb1);
    event.registerCallback(cb2);
    event.fire('data');

    expect(cb1).toHaveBeenCalledWith('data');
    expect(cb2).toHaveBeenCalledWith('data');

    event.unregisterCallback(cb1);
    event.fire('again');

    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledTimes(2);
    expect(event.callbacks).toEqual([cb2]);
  });

  it('ignores unregistering an unknown callback', () => {
    const event = new ObservableEvent('change');
    const cb = jest.fn();
    event.registerCallback(cb);

    event.unregisterCallback(jest.fn());

    expect(event.callbacks).toEqual([cb]);
  });

});

describe('Observable', () => {

  let observable: Observable;

  beforeEach(() => {
    observable = new Observable();
  });

  it('calls all callbacks registered for an event with the dispatched data', () => {
    const cb1 = jest.fn();
    const cb2 = jest.fn();
    const other = jest.fn();

    observable.on('change', cb1);
    observable.on('change', cb2);
    observable.on('other', other);
    observable.dispatch('change', { foo: 'bar' });

    expect(cb1).toHaveBeenCalledWith({ foo: 'bar' });
    expect(cb2).toHaveBeenCalledWith({ foo: 'bar' });
    expect(other).not.toHaveBeenCalled();
  });

  it('calls callbacks in registration order', () => {
    const calls: string[] = [];
    observable.on('change', () => calls.push('first'));
    observable.on('change', () => calls.push('second'));

    observable.dispatch('change', undefined);

    expect(calls).toEqual(['first', 'second']);
  });

  it('does nothing when dispatching an event without listeners', () => {
    expect(() => observable.dispatch('unknown', 1)).not.toThrow();
  });

  it('unregisters a callback', () => {
    const cb1 = jest.fn();
    const cb2 = jest.fn();
    observable.on('change', cb1);
    observable.on('change', cb2);

    observable.un('change', cb1);
    observable.dispatch('change', 1);

    expect(cb1).not.toHaveBeenCalled();
    expect(cb2).toHaveBeenCalledWith(1);
  });

  it('ignores unregistering unknown events or callbacks', () => {
    const cb = jest.fn();
    observable.on('change', cb);

    expect(() => observable.un('unknown', cb)).not.toThrow();
    expect(() => observable.un('change', jest.fn())).not.toThrow();

    observable.dispatch('change', 1);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('allows re-registering after the last callback was removed', () => {
    const cb = jest.fn();
    observable.on('change', cb);
    observable.un('change', cb);
    observable.dispatch('change', 1);
    expect(cb).not.toHaveBeenCalled();

    observable.on('change', cb);
    observable.dispatch('change', 2);
    expect(cb).toHaveBeenCalledWith(2);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('keeps notifying the other callbacks when one unregisters itself during dispatch', () => {
    const once: jest.Mock = jest.fn(() => observable.un('change', once));
    const cb = jest.fn();
    observable.on('change', once);
    observable.on('change', cb);

    observable.dispatch('change', 1);
    observable.dispatch('change', 2);

    expect(once).toHaveBeenCalledTimes(1);
    expect(once).toHaveBeenCalledWith(1);
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('does not call callbacks registered during dispatch until the next dispatch', () => {
    const late = jest.fn();
    const registering = jest.fn(() => observable.on('change', late));
    observable.on('change', registering);

    observable.dispatch('change', 1);
    expect(late).not.toHaveBeenCalled();

    observable.dispatch('change', 2);
    expect(late).toHaveBeenCalledWith(2);
  });

});
