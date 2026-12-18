import { PlatformAccessory, PrimitiveTypes, Service } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { MQTTKey, MQTTKeys, SensorCharacteristicKey, SensorType } from '../../model/enums.js';
import { AccessoryDependency } from '../../model/types.js';

export type SensorInfo = { characteristicKey: SensorCharacteristicKey };

const SENSOR_MAP: { [key in SensorType]: SensorInfo } = {
  [SensorType.ContactSensor]: { characteristicKey: SensorCharacteristicKey.ContactSensorState },
  [SensorType.LeakSensor]: { characteristicKey: SensorCharacteristicKey.LeakDetected },
  [SensorType.MotionSensor]: { characteristicKey: SensorCharacteristicKey.MotionDetected },
  [SensorType.OccupancySensor]: { characteristicKey: SensorCharacteristicKey.OccupancyDetected },
};

export type AlertSensorDependency = AccessoryDependency & {
  name: string,
  setUpdateHandler: (mqttKeys: MQTTKeys, onUpdateHandler: OnUpdateHandler) => (void),
}

export class AlertSensorAccessoryAddon {

  private readonly service: Service;
  private readonly sensorInfo: SensorInfo;

  public static cleanupUnused(platformAccessory: PlatformAccessory, keep?: Service) {

    for (const service of [...platformAccessory.services]) {
      if (service.subtype === AlertSensorAccessoryAddon.name && service !== keep) {
        platformAccessory.removeService(service);
      }
    }
  }

  constructor(private readonly dependency: AlertSensorDependency, alertCount: number | undefined, type: SensorType) {

    this.sensorInfo = SENSOR_MAP[type];
    if (this.sensorInfo === undefined) {
      throw new Error(`Unexpected sensor type '${type}'`);
    }

    const name = strings.waterHeater.alert.replace('%s', dependency.name);

    let service = dependency.platformAccessory.getServiceById(dependency.Service[type], AlertSensorAccessoryAddon.name);
    if (!service) {
      service = dependency.platformAccessory.addService(dependency.Service[type], name, AlertSensorAccessoryAddon.name);
      service.addOptionalCharacteristic(dependency.Characteristic.ConfiguredName);
      service.setCharacteristic(dependency.Characteristic.ConfiguredName, name);
    }

    this.service = service;
    AlertSensorAccessoryAddon.cleanupUnused(dependency.platformAccessory, service);

    this.update(alertCount ?? 0);

    dependency.setUpdateHandler(MQTTKeys(MQTTKey.ALERT_COUNT_D, MQTTKey.ALERT_COUNT_U), async (value: PrimitiveTypes) => {
      if (typeof value !== 'number') {
        dependency.log.error(strings.accessory.badValue, dependency.name, 'number', 'Alert', `${JSON.stringify(value)}`);
        return;
      }
      this.update(value);
    });
  }

  private update(alertCount: number) {
    const characteristic = this.dependency.Characteristic[this.sensorInfo.characteristicKey];
    this.service.updateCharacteristic(characteristic, alertCount > 0 ? 1 : 0);
  }
}
