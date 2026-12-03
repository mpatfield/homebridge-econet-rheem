import { CharacteristicValue, PlatformAccessory, PrimitiveTypes, Service, WithUUID } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { AlertSensorType, MQTTKey, MQTTKeys } from '../../model/enums.js';
import { AccessoryDependency } from '../../model/types.js';

type SensorDefinition = {
  service: WithUUID<typeof Service>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  characteristic: any,
  alert: CharacteristicValue,
  clear: CharacteristicValue,
}

export type AlertSensorDependency = AccessoryDependency & {
  name: string,
  setUpdateHandler: (mqttKeys: MQTTKeys, onUpdateHandler: OnUpdateHandler) => (void),
}

export class AlertSensorAccessoryAddon {

  private readonly service: Service;
  private readonly sensor: SensorDefinition;

  public static cleanupUnused(platformAccessory: PlatformAccessory, keep?: Service) {

    for (const service of [...platformAccessory.services]) {
      if (service.subtype === AlertSensorAccessoryAddon.name && service !== keep) {
        platformAccessory.removeService(service);
      }
    }
  }

  constructor(private readonly dependency: AlertSensorDependency, alertCount: number | undefined, type: AlertSensorType = AlertSensorType.Contact) {

    this.sensor = this.getSensorDefinition(type);

    const subtype = AlertSensorAccessoryAddon.name;
    const name = strings.waterHeater.alert;

    let service = dependency.platformAccessory.getServiceById(this.sensor.service, subtype);
    if (!service) {
      service = dependency.platformAccessory.addService(this.sensor.service, name, subtype);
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

  private getSensorDefinition(type: AlertSensorType): SensorDefinition {

    const { Service, Characteristic } = this.dependency;

    switch (type) {
    case AlertSensorType.Motion:
      return { service: Service.MotionSensor, characteristic: Characteristic.MotionDetected, alert: true, clear: false };
    case AlertSensorType.Leak:
      return { service: Service.LeakSensor, characteristic: Characteristic.LeakDetected,
        alert: Characteristic.LeakDetected.LEAK_DETECTED, clear: Characteristic.LeakDetected.LEAK_NOT_DETECTED };
    case AlertSensorType.Occupancy:
      return { service: Service.OccupancySensor, characteristic: Characteristic.OccupancyDetected,
        alert: Characteristic.OccupancyDetected.OCCUPANCY_DETECTED, clear: Characteristic.OccupancyDetected.OCCUPANCY_NOT_DETECTED };
    case AlertSensorType.Contact:
    default:
      // Open while the water heater has alerts
      return { service: Service.ContactSensor, characteristic: Characteristic.ContactSensorState,
        alert: Characteristic.ContactSensorState.CONTACT_NOT_DETECTED, clear: Characteristic.ContactSensorState.CONTACT_DETECTED };
    }
  }

  private update(alertCount: number) {
    this.service.updateCharacteristic(this.sensor.characteristic, alertCount > 0 ? this.sensor.alert : this.sensor.clear);
  }
}
