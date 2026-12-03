import { PrimitiveTypes } from 'homebridge';

import { TemperatureControlAccessory, TemperatureDefaults } from './temperatureControl.js';

import { OnUpdateHandler, ValueOrObject } from '../abstract/base.js';

import { AlertSensorAccessoryAddon } from '../addon/alert.js';
import { HealthAccessoryAddon } from '../addon/health.js';
import { ModeSwitcherAccessoryAddon } from '../addon/modes.js';
import { ShutOffValveAccessoryAddon } from '../addon/valve.js';

import { strings } from '../../i18n/i18n.js';

import { AccessoryType, CustomCharacteristicKey, EveCharacteristicKey, HKCharacteristicKey, MQTTKey, MQTTKeys } from '../../model/enums.js';
import { HistoryType } from '../../model/history.js';
import { AccessoryDependency, WaterHeaterData } from '../../model/types.js';

import { HOUR } from '../../tools/time.js';

const DEFAULT_SETPOINT = 50;
const DEFAULT_LOWER_LIMIT = 35;
const DEFAULT_UPPER_LIMIT = 65;

type TemperatureEntry = { temperature: number, timestamp: number }

export class WaterHeaterAccessory extends TemperatureControlAccessory {

  protected getAccessoryType(): AccessoryType {
    return AccessoryType.HeaterCooler;
  }

  private lastTemperatureEntry?: TemperatureEntry;

  private shutOffValve?: ShutOffValveAccessoryAddon;

  constructor(dependency: AccessoryDependency, data: WaterHeaterData) {
    super(dependency, data, TemperatureDefaults(DEFAULT_SETPOINT, DEFAULT_LOWER_LIMIT, DEFAULT_UPPER_LIMIT));

    const active = this.getValue(data['@ENABLED']) === 1 ? dependency.Characteristic.Active.ACTIVE : dependency.Characteristic.Active.INACTIVE;
    const enabledMQTTKeys = MQTTKeys(MQTTKey.ENABLED_D, MQTTKey.ENABLED_U);
    this.setup(HKCharacteristicKey.Active, active, enabledMQTTKeys,
      this.bindOnUpdateNumericBoolean(HKCharacteristicKey.Active, strings.waterHeater.enabled, strings.waterHeater.disabled),
      this.bindOnSetNumericBoolean(HKCharacteristicKey.Active, enabledMQTTKeys, strings.waterHeater.enabledSet, strings.waterHeater.disabledSet));

    this.setCharacteristicValue(HKCharacteristicKey.TargetHeaterCoolerState, dependency.Characteristic.TargetHeaterCoolerState.HEAT)
      ?.setProps({ validValues: [dependency.Characteristic.TargetHeaterCoolerState.HEAT] });

    const running = (this.getValue(data['@RUNNING'])?.replace(/\s/g, '') ?? '').length > 0;
    const initialState = running ? dependency.Characteristic.CurrentHeaterCoolerState.HEATING : dependency.Characteristic.CurrentHeaterCoolerState.IDLE;
    const runningMQTTKeys = MQTTKeys(MQTTKey.RUNNING_D, MQTTKey.RUNNING_U);
    this.setup(HKCharacteristicKey.CurrentHeaterCoolerState, initialState, runningMQTTKeys,
      this.bindOnCurrentStateUpdate(),
    )?.setProps({ validValues: [dependency.Characteristic.CurrentHeaterCoolerState.IDLE, dependency.Characteristic.CurrentHeaterCoolerState.HEATING] });
    this.recordHistory(HistoryType.CUSTOM, { status: running ? 1 : 0 }, true);

    this.setupThreshold(HKCharacteristicKey.HeatingThresholdTemperature, data['@SETPOINT'], MQTTKeys(MQTTKey.SETPOINT_D, MQTTKey.SETPOINT_U));

    const startingCurrentConsumption = this.getProperty(EveCharacteristicKey.CurrentConsumption) ?? 0;
    this.setup(EveCharacteristicKey.CurrentConsumption, startingCurrentConsumption, MQTTKeys(MQTTKey.CURRENT_CONSUMPTION_D, MQTTKey.UNDEFINED),
      this.bindOnUpdateNumeric(EveCharacteristicKey.CurrentConsumption, strings.waterHeater.currentConsumption, (value) => {
        this.recordHistory(HistoryType.CUSTOM, { power: value });
      }));

    const startingTotalConsumption = this.getProperty(EveCharacteristicKey.TotalConsumption) ?? 0;
    this.setup(EveCharacteristicKey.TotalConsumption, startingTotalConsumption, MQTTKeys(MQTTKey.TOTAL_CONSUMPTION_D, MQTTKey.UNDEFINED),
      this.bindOnUpdateNumeric(EveCharacteristicKey.TotalConsumption, strings.waterHeater.totalConsumption));

    const hotWaterAvailable = this.getHotWaterAvailable(data['@HOTWATER']);
    this.setup(CustomCharacteristicKey.HotWaterAvailable, hotWaterAvailable, MQTTKeys(MQTTKey.HOT_WATER_AVAILABLE_D, MQTTKey.HOT_WATER_AVAILABLE_U),
      async (value) => {
        const hotWaterAvailable = this.getHotWaterAvailable(value);
        this.onUpdate(CustomCharacteristicKey.HotWaterAvailable, hotWaterAvailable);
      },
    );

    this.setup(CustomCharacteristicKey.RecoveryRate, 0, MQTTKeys(MQTTKey.CURRENT_TEMP_D, MQTTKey.UNDEFINED), async (value) => {
      this.onUpdate(CustomCharacteristicKey.RecoveryRate, this.getRecoveryRate(value as number));
    });

    const startingAmbientTemperature = this.getProperty(CustomCharacteristicKey.AmbientTemperature) ?? 0;
    this.setup(CustomCharacteristicKey.AmbientTemperature, startingAmbientTemperature, MQTTKeys(MQTTKey.AMBIENT_TEMP_D, MQTTKey.UNDEFINED), async (value) => {
      this.onUpdate(CustomCharacteristicKey.AmbientTemperature, value);
    });

    if (dependency?.device?.featureModes === true && data['@MODE'] !== undefined) {
      const enabled = active === dependency.Characteristic.Active.ACTIVE;
      const addonDependency = {
        name: this.name,
        isDeviceAuth: this.isDeviceAuth,
        setUpdateHandler: this.setUpdateHandler,
        onSet: this.onSet,
        publishPayload: this.publishPayload,
        ...dependency,
      };
      new ModeSwitcherAccessoryAddon(addonDependency, data['@MODE'], enabled);
    } else {
      ModeSwitcherAccessoryAddon.cleanupUnused(dependency.platformAccessory);
    }

    const device = dependency.device;

    if (device?.featureAlert === true) {
      const alertDependency = { name: this.name, setUpdateHandler: this.setUpdateHandler.bind(this), ...dependency };
      new AlertSensorAccessoryAddon(alertDependency, data['@ALERTCOUNT'], device.alertSensorType);
    } else {
      AlertSensorAccessoryAddon.cleanupUnused(dependency.platformAccessory);
    }

    // Only the user connection reports the valve state
    const isValveOpen = this.isDeviceAuth ? undefined : ShutOffValveAccessoryAddon.isOpen(data['@VALVESTATUS']);
    if (device?.featureShutOffValve === true && isValveOpen !== undefined) {
      this.shutOffValve = new ShutOffValveAccessoryAddon({ name: this.name, ...dependency }, isValveOpen);
    } else {
      ShutOffValveAccessoryAddon.cleanupUnused(dependency.platformAccessory);
    }

    const healthDependency = { setup: this.setup.bind(this), bindOnUpdateNumeric: this.bindOnUpdateNumeric.bind(this) };
    new HealthAccessoryAddon(healthDependency, data, device?.featureHealth === true);
  }

  public mqttMessageReceived(message: Record<string, ValueOrObject<PrimitiveTypes>>): void {
    super.mqttMessageReceived(message);

    // The base handlers only see @VALVESTATUS's value, but the valve state is in its title
    if (this.shutOffValve === undefined || message.serial_number !== this.identifier || !(MQTTKey.VALVE_STATUS_U in message)) {
      return;
    }

    const isOpen = ShutOffValveAccessoryAddon.isOpen(message[MQTTKey.VALVE_STATUS_U]);
    if (isOpen !== undefined) {
      this.shutOffValve.update(isOpen);
    }
  }

  private getRecoveryRate(temperature: number): number {

    let recoveryRate = 0;

    const currentEntry: TemperatureEntry = { temperature: temperature, timestamp: Date.now() };
    if (this.lastTemperatureEntry !== undefined && currentEntry.temperature > this.lastTemperatureEntry.temperature) {

      const deltaTemp = currentEntry.temperature - this.lastTemperatureEntry.temperature;
      const deltaTime = currentEntry.timestamp - this.lastTemperatureEntry.timestamp;

      recoveryRate = (deltaTemp / deltaTime) * HOUR;
    }

    this.lastTemperatureEntry = currentEntry;

    return recoveryRate;
  }

  private bindOnCurrentStateUpdate(): OnUpdateHandler {
    return (async (value: PrimitiveTypes) => {

      let running: boolean;
      if (this.isDeviceAuth) {

        if (typeof value !== 'number') {
          this.log.error(strings.accessory.badValue, this.name, 'number', HKCharacteristicKey.CurrentHeaterCoolerState, `${JSON.stringify(value)}`);
          return;
        }

        running = value === 1;
      } else {

        if (typeof value !== 'string') {
          this.log.error(strings.accessory.badValue, this.name, 'string', HKCharacteristicKey.CurrentHeaterCoolerState, `${JSON.stringify(value)}`);
          return;
        }

        running = value.replace(/\s/g, '').length > 0;
      }

      const state = running ? this.Characteristic.CurrentHeaterCoolerState.HEATING : this.Characteristic.CurrentHeaterCoolerState.IDLE;
      const logString = running ? strings.waterHeater.running : strings.waterHeater.idle;

      this.onUpdate(HKCharacteristicKey.CurrentHeaterCoolerState, state, logString);

      this.recordHistory(HistoryType.CUSTOM, { status: running ? 1 : 0 }, true);

    }).bind(this);
  }

  private getHotWaterAvailable(value: unknown): number {

    if (typeof value === 'number') {
      return value;
    }

    if (typeof value !== 'string') {
      return 100;
    }

    if (value.includes('empty') || value.includes('zero')) {
      return 0;
    }
    
    if (value.includes('ten')) {
      return 10;
    }
    
    if (value.includes('fourty')) {
      return 40;
    }
    
    if (value.includes('hundred') || value.includes('hundread')) {
      return 100;
    }

    return 100;
  }
}