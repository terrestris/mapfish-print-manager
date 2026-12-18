import Logger from 'js-logger';

// Install the console defaults only if the host application has not
// configured js-logger yet (the initial level is OFF). Otherwise importing
// this library would overwrite the host's level and handler.
if (Logger.getLevel() === Logger.OFF) {
  Logger.useDefaults();
}

export default Logger;
