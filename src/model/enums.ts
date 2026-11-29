export enum AccessoryType {
  HeaterCooler = 'HeaterCooler',
  Thermostat = 'Thermostat',
}

export enum EquipmentType {
  THERMOSTAT = 'HVAC',
  WATER_HEATER = 'WH'
}

export enum DeviceType {
  THERMOSTAT = 'HVAC',
  WH_ELECTRIC_TANK = 'WH_ELECTRIC_TANK',
  WH_HEAT_PUMP = 'WH_HEAT_PUMP',
  WH_TANKLESS = 'WH_TANKLESS',
}

export enum SensorType {
  ContactSensor = 'ContactSensor',
  LeakSensor = 'LeakSensor',
  MotionSensor = 'MotionSensor',
  OccupancySensor = 'OccupancySensor',
}

export type CharacteristicKey = CustomCharacteristicKey | HKCharacteristicKey | EveCharacteristicKey;

export enum CustomCharacteristicKey {
  AlarmDescription = 'AlarmDescription',
  AmbientTemperature = 'AmbientTemperature',
  CompressorHealth = 'CompressorHealth',
  ElementHealth = 'ElementHealth',
  HotWaterAvailable = 'HotWaterAvailable',
  /** @deprecated */
  RecoveryRate = 'RecoveryRate',
  TemperatureDelta = 'TemperatureDelta',
}

export enum HKCharacteristicKey {
  Active = 'Active',
  CoolingThresholdTemperature = 'CoolingThresholdTemperature',
  CurrentHeaterCoolerState = 'CurrentHeaterCoolerState',
  CurrentHeatingCoolingState = 'CurrentHeatingCoolingState',
  CurrentRelativeHumidity = 'CurrentRelativeHumidity',
  CurrentTemperature = 'CurrentTemperature',
  HeatingThresholdTemperature = 'HeatingThresholdTemperature',
  StatusFault = 'StatusFault',
  TargetHeaterCoolerState = 'TargetHeaterCoolerState',
  TargetHeatingCoolingState = 'TargetHeatingCoolingState',
  TargetTemperature = 'TargetTemperature',
  TemperatureDisplayUnits = 'TemperatureDisplayUnits',
}

export enum EveCharacteristicKey {
  CurrentConsumption = 'CurrentConsumption',
  LastActivation = 'LastActivation',
  TotalConsumption = 'TotalConsumption',
}

export enum SensorCharacteristicKey {
  ContactSensorState = 'ContactSensorState',
  LeakDetected = 'LeakDetected',
  MotionDetected = 'MotionDetected',
  OccupancyDetected = 'OccupancyDetected',
}

export enum MQTTKey {
  UNDEFINED = 'MQTT_KEY_UNDEFINED',
  UNKNOWN = 'MQTT_KEY_UNKNOWN',
  ALARM_D = 'ALARM_01',
  ALERT_COUNT_D = 'ALRMALRT',
  ALERT_COUNT_U = '@ALERTCOUNT',
  AMBIENT_TEMP_D = 'AMBIENTT',
  COMPRESSOR_HEALTH_U = '@COMBUSTION',
  COOL_SETPOINT_U = '@COOLSETPOINT',
  CURRENT_TEMP_D = 'UPHTRTMP',
  CURRENT_CONSUMPTION_D = 'POWRWATT',
  ELEMENT_HEALTH_U = '@TANK',
  ENABLED_D = 'WHTRENAB',
  ENABLED_U = '@ENABLED',
  HEAT_SETPOINT_U = '@HEATSETPOINT',
  HUMIDITY_U = '@HUMIDITY',
  HOT_WATER_AVAILABLE_D = 'HOTWATER',
  HOT_WATER_AVAILABLE_U = '@HOTWATER',
  MODE_D = 'WHTRCNFG',
  MODE_U = '@MODE',
  RUNNING_D = 'COMP_RLY',
  RUNNING_U = '@RUNNING',
  RUNNINGSTATUS_U = '@RUNNING_STATUS',
  SETPOINT_D = 'WHTRSETP',
  SETPOINT_U = '@SETPOINT',
  TOTAL_CONSUMPTION_D = 'TOTALKWH',
  VACATION_D = 'VACA_NET',
  VALVE_STATUS_U = '@VALVESTATUS',
}

export type MQTTKeys = { device: MQTTKey, user: MQTTKey};

export function MQTTKeys(device: MQTTKey, user: MQTTKey): MQTTKeys {
  return { device, user };
}

export enum ThermostatMode {
  OFF = 'OFF',
  HEATING = 'HEATING',
  COOLING = 'COOLING',
  AUTO = 'AUTO',
  FAN_ONLY = 'FAN_ONLY',
  EMERGENCY_HEAT = 'EMERGENCY_HEAT',
}

export enum TimeUnits {
  MILLISECONDS = 'MILLISECONDS',
  SECONDS = 'SECONDS',
  MINUTES = 'MINUTES',
  HOURS = 'HOURS',
}
