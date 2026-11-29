const en = {

  accessory: {
    alert: '%s has an alert', // device name
    badValue: '%s expected a %s for %s but received %s', // device name, value type, characteristic name, value
    outOfRange: '%s is trying to set %s to %s which is out of the allowed range. Setting to %s.', // device name, characteristic name, number, number
  },

  characteristic: {
    ambientTemperature: 'Ambient Temperature',
    compressorHealth: 'Compressor Health',
    elementHealth: 'Element Health',
    hotWaterAvailable: 'Hot Water',
    TemperatureDelta: 'Temperature Δ',
    TemperatureDeltaUnits: '° per hour',
  },

  config: {

    continue: 'Continue %s', // arrow icon

    description: {
      account: 'Dedicated account recommended. See documentation.',
      deviceFeatures: 'Enable or disable features for a specific device',
    },

    enumNames: {
      sensorContact: 'Contact',
      sensorLeak: 'Leak',
      sensorMotion: 'Motion',
      sensorOccupancy: 'Occupancy',
      thermostat: 'Thermostat',
      waterHeaterElectricTank: 'Electric Tank Water Heater',
      waterHeaterHeatPump: 'Heat Pump Water Heater',
      waterHeaterTankless: 'Tankless Water Heater',
    },

    needed: 'You will need your Rheem username and password',
    support: 'For documentation and support please visit %s', // url
    thankYou: 'Thank you for installing Homebridge EcoNet Rheem',

    title: {
      activeKey: 'Active Key',
      device: 'Device',
      deviceFeatures: 'Device Features',
      deviceName: 'Device Name',
      disableLogging: 'Disable Logging',
      email: 'Email',
      enableHistory: 'History (Eve)',
      featureAlert: 'Alert Sensor',
      featureEnergy: 'Total Consumption (Eve)',
      featureHealth: 'Health (Eve)',
      featureModes: 'Enable Mode Switcher',
      featureValve: 'Valve Sensor',
      ignore: 'Remove from HomeKit',
      password: 'Password',
      serialNumber: 'Serial Number',
      type: 'Type',
    },
  },

  equipment: {
    missingSerial: 'Equipment has missing serial number',
    unsupported: 'Unsupported equipment type: %s', // device name
  },

  general: {
    brand: 'EcoNet',
  },

  history: {
    cleanup: 'Removing history for %s', // device name
    cleanupFailed: 'Unable to remove history for %s. Try manually removing the file %s from your Homebridge \'persist\' directory.', // device name, filename
    entry: '%s logging history entry:', // device name
  },

  http: {
    authSuccess: 'Successfully authenticated',
    noDataReceived: 'No data received from EcoNet',
    reauthFailed: '%s failed to reauthenticate', // device name
    retryInMinutes: 'Request failed. Retrying in %d minutes…', // number
    retryInSeconds: 'Request failed. Retrying in %d seconds…', // number
    retryFailed: 'Unable to retry %s. You may need to restart the EcoNet Rheem plugin.', // request name
  },

  mqtt: {
    connected: '%s connected and listening for updates', // device name
    disconnected: '%s disconnected', // device name
    error: '%s client error', // device name
    idleConnection: '%s connection is idle. Attempting to reconnect…', // device name
    new: '%s creating a new client with id %s', // device name, uuid
    notConnected: '%s not connected', // device name
    parseFailed: '%s failed to parse message', // device name
    reconnectMinutes: '%s will attempt to reconnect in %d minutes…', // device name, number
    reconnectSeconds: '%s will attempt to reconnect in %d seconds…', // device name, number
    reuse: '%s reusing existing client with id %s', // device name, uuid
    unstable: '%s connection is unstable. Attempting to reauthenticate…', // device name
  },

  startup: {
    badConfig: 'One or more required variables are missing from the config. Please check the documentation.',
    ignoredDevice: 'Skipping ignored device:',
    newEquipment: 'Adding new device:',
    noEquipment: 'No equipment found',
    removeDevice: 'Removing device:',
    restoringDevice: 'Restoring device:',
  },

  temperatureControl: {
    current: '%s temperature is %d°%s', // accessory name, number, units
    target: '%s target temperature is %d°%s', // accessory name, number, units
    targetSet: 'Setting %s temperature to %d°%s…', // accessory name, number, units
  },

  thermostat: {
    humidity: '%s humidity is %d%', // device name
    stateAutoFuture: 'Settings %s to Auto…', // device name
    stateCool: '%s set to Cool', // device name
    stateCoolFuture: 'Settings %s to Cool…', // device name
    stateHeat: '%s set to Heat', // device name
    stateHeatFuture: 'Settings %s to Heat…', // device name
    stateOff: '%s set to Off', // device name
    stateOffFuture: 'Settings %s to Off…', // device name
    targetSetFailed: '%s unabled to set target with value %s', // device name, value
  },

  waterHeater: {
    alert: '%s Alert', // device name
    compressorHealth: '%s compressor health is %d%', // device name
    currentConsumption: '%s consumption is %dW', // accessory name, value
    disabled: '%s is disabled', // device name
    disabledSet: 'Setting %s to disabled…', // device name
    elementHealth: '%s element health is %d%', // device name
    idle: '%s is idle', // device name
    enabled: '%s is enabled', // device name
    enabledSet: 'Setting %s to enabled…', // device name
    mode: '%s mode is %s', // device name, mode name
    modeSet: 'Setting %s mode to %s…', // device name, mode name
    running: '%s is heating', // device name
    valve: '%s Valve', // device name
    valveClosed: '%s shut-off valve is closed', // device name
    valveOpen: '%s shut-off valve is open', // device name
    totalConsumption: '%s consumption is %dkWh', // accessory name, value
  },
};

export default en;