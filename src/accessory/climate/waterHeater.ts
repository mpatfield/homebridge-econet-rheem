import { PrimitiveTypes } from 'homebridge';

import { TemperatureControlAccessory, TemperatureDefaults } from './temperatureControl.js';

import { OnUpdateHandler } from '../abstract/base.js';

import { AlertSensorAccessoryAddon } from '../addon/alert.js';
import { HealthAccessoryAddon } from '../addon/health.js';
import { ShutOffValveAccessoryAddon } from '../addon/valve.js';

import { strings } from '../../i18n/i18n.js';

import { AccessoryType, CustomCharacteristicKey, EveCharacteristicKey, HKCharacteristicKey, MQTTKey, MQTTKeys } from '../../model/enums.js';
import { HistoryType } from '../../model/history.js';
import { EconetApi } from '../../model/http.js';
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

  private onAlertMessage?: () => void;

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

    if (dependency.device?.featureEnergy === true) {
      if (this.isDeviceAuth) {
        this.log.warning(strings.waterHeater.ignoreEnergy, this.name);
      } else {
        this.setupCharacteristic(EveCharacteristicKey.TotalConsumption, startingTotalConsumption);
        EconetApi.watchTotalEnergyUsage(data, (total) => {
          this.onUpdate(EveCharacteristicKey.TotalConsumption, total, strings.waterHeater.totalConsumption.replace('%d', total.toFixed(2)));
        });
      }
    }

    const hotWaterAvailable = this.getHotWaterAvailable(data['@HOTWATER']);
    this.setup(CustomCharacteristicKey.HotWaterAvailable, hotWaterAvailable, MQTTKeys(MQTTKey.HOT_WATER_AVAILABLE_D, MQTTKey.HOT_WATER_AVAILABLE_U),
      async (value) => {
        const hotWaterAvailable = this.getHotWaterAvailable(value);
        this.onUpdate(CustomCharacteristicKey.HotWaterAvailable, hotWaterAvailable);
      },
    );

    this.setup(CustomCharacteristicKey.TemperatureDelta, 0, MQTTKeys(MQTTKey.CURRENT_TEMP_D, MQTTKey.UNDEFINED), async (value) => {
      this.onUpdate(CustomCharacteristicKey.TemperatureDelta, this.getTemperatureDelta(value as number));
    });

    const recoveryRate = this.service.getCharacteristic(this.characteristicFromKey(CustomCharacteristicKey.RecoveryRate));
    if (recoveryRate !== undefined) {
      this.service.removeCharacteristic(recoveryRate);
    }

    const startingAmbientTemperature = this.getProperty(CustomCharacteristicKey.AmbientTemperature) ?? 0;
    this.setup(CustomCharacteristicKey.AmbientTemperature, startingAmbientTemperature, MQTTKeys(MQTTKey.AMBIENT_TEMP_D, MQTTKey.UNDEFINED), async (value) => {
      this.onUpdate(CustomCharacteristicKey.AmbientTemperature, value);
    });

    const device = dependency.device;

    if (device?.featureAlert !== undefined) {
      const alertDependency = { name: this.name, setUpdateHandler: this.setUpdateHandler.bind(this), ...dependency };
      new AlertSensorAccessoryAddon(alertDependency, data['@ALERTCOUNT'], device.featureAlert);
    } else {
      AlertSensorAccessoryAddon.cleanupUnused(dependency.platformAccessory);
    }

    if (device?.featureHealth === true) {
      const healthDependency = { setupCharacteristic: this.setupCharacteristic.bind(this), onUpdate: this.onUpdate.bind(this) };
      new HealthAccessoryAddon(healthDependency, data);
    }

    if (device?.featureValve === true && !this.isDeviceAuth) {
      const valveDependency = { name: this.name, setUpdateHandler: this.setUpdateHandler.bind(this), ...dependency };
      new ShutOffValveAccessoryAddon(valveDependency, data['@VALVESTATUS']);

    } else {
      
      if (device?.featureValve === true) {
        this.log.warning(
          `\nValve feature is currently unsupported with Advanced Setup.
Please open a ticket if you'd like to help. No programming experience required.
https://github.com/mpatfield/homebridge-econet-rheem/issues/new/choose`,
        );
      }

      ShutOffValveAccessoryAddon.cleanupUnused(dependency.platformAccessory);
    }

    if (!this.isDeviceAuth && (device?.featureAlert !== undefined || device?.featureValve === true)) {
      this.watchStatus(data);
    }
  }

  private watchStatus(data: WaterHeaterData) {

    const checkSoon = EconetApi.watchStatus(data, (latest: WaterHeaterData) => {

      const alertCount = latest['@ALERTCOUNT'];
      const valveStatus = latest['@VALVESTATUS'];

      this.notifyUpdateHandlers({
        ...(alertCount !== undefined && { [MQTTKey.ALERT_COUNT_U]: alertCount }),
        ...(valveStatus !== undefined && { [MQTTKey.VALVE_STATUS_U]: valveStatus }),
      });

      return (alertCount ?? 0) > 0 || (valveStatus !== undefined && !ShutOffValveAccessoryAddon.isOpen(valveStatus));
    });

    this.onAlertMessage = checkSoon;
  }

  public override mqttMessageReceived(message: Parameters<TemperatureControlAccessory['mqttMessageReceived']>[0]): void {
    super.mqttMessageReceived(message);

    if (message.serial_number === this.identifier && message[MQTTKey.ALERT_COUNT_U] !== undefined) {
      this.onAlertMessage?.();
    }
  }

  private getTemperatureDelta(temperature: number): number {

    let delta = 0;

    const currentEntry: TemperatureEntry = { temperature: temperature, timestamp: Date.now() };
    if (this.lastTemperatureEntry !== undefined) {

      const deltaTemp = currentEntry.temperature - this.lastTemperatureEntry.temperature;
      const deltaTime = currentEntry.timestamp - this.lastTemperatureEntry.timestamp;

      delta = (deltaTemp / deltaTime) * HOUR;
      delta = Math.sign(delta) * Math.round(Math.abs(delta) * 10) / 10;
    }

    this.lastTemperatureEntry = currentEntry;

    return delta;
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