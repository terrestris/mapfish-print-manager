import type JsLogger from 'js-logger';

describe('Logger', () => {
  let jsLogger: typeof JsLogger;

  const importLogger = () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../../src/util/Logger');
  };

  beforeEach(() => {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    jsLogger = require('js-logger');
  });

  it('installs console defaults if js-logger is not configured', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    importLogger();
    jsLogger.warn('lib warning');

    expect(jsLogger.getLevel()).toBe(jsLogger.DEBUG);
    expect(warnSpy).toHaveBeenCalledWith('lib warning');
    warnSpy.mockRestore();
  });

  it('keeps the level and handler configured by the host application', () => {
    const handler = jest.fn();
    jsLogger.setLevel(jsLogger.ERROR);
    jsLogger.setHandler(handler);

    importLogger();
    jsLogger.debug('debug');
    jsLogger.error('error');

    expect(jsLogger.getLevel()).toBe(jsLogger.ERROR);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0][0]).toBe('error');
  });
});
