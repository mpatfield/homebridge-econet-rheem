import { PlatformAccessory, Service } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { MQTTKey, MQTTKeys } from '../../model/enums.js';
import { AccessoryDependency, ValveStatus } from '../../model/types.js';

export type ShutOffValveDependency = AccessoryDependency & {
  name: string,
  setUpdateHandler: (mqttKeys: MQTTKeys, onUpdateHandler: OnUpdateHandler) => (void),
}

export class ShutOffValveAccessoryAddon {

  private readonly service?: Service;

  // e.g. `{ title: 'Shut-OFF Valve - Closed', value: 0 }`, prefer the title since it is explicit about the state
  public static isOpen(status: ValveStatus | number | undefined): boolean {

    if (typeof status !== 'object') {
      return status === 1;
    }

    const title = status.title?.trim().toLowerCase();
    if (title?.endsWith('closed')) {
      return false;
    }

    return title?.endsWith('open') || status.value === 1;
  }

  public static cleanupUnused(platformAccessory: PlatformAccessory) {

    for (const service of [...platformAccessory.services]) {
      if (service.subtype === ShutOffValveAccessoryAddon.name) {
        platformAccessory.removeService(service);
      }
    }
  }

  constructor(private readonly dependency: ShutOffValveDependency, valveStatus: ValveStatus | undefined) {

    const name = strings.waterHeater.valve.replace('%s', dependency.name);

    this.service = dependency.platformAccessory.getServiceById(dependency.Service.ContactSensor, ShutOffValveAccessoryAddon.name);
    if (this.service === undefined) {
      this.service = dependency.platformAccessory.addService(dependency.Service.ContactSensor, name, ShutOffValveAccessoryAddon.name);
      this.service.addOptionalCharacteristic(dependency.Characteristic.ConfiguredName);
      this.service.setCharacteristic(dependency.Characteristic.ConfiguredName, name);
    }

    this.update(ShutOffValveAccessoryAddon.isOpen(valveStatus), false);

    dependency.setUpdateHandler(MQTTKeys(MQTTKey.UNKNOWN, MQTTKey.VALVE_STATUS_U), async (value, raw) => {
      this.update(ShutOffValveAccessoryAddon.isOpen((raw ?? value) as ValveStatus | number));
    });
  }

  private update(isOpen: boolean, log: boolean = true) {

    const characteristic = this.dependency.Characteristic.ContactSensorState;
    const state = isOpen ? characteristic.CONTACT_NOT_DETECTED : characteristic.CONTACT_DETECTED;
    if (this.service?.getCharacteristic(characteristic).value === state) {
      return;
    }

    this.service?.updateCharacteristic(characteristic, state);

    if (!log || (this.dependency.disableLogging && !this.dependency.debug)) {
      return;
    }

    this.dependency.log.always(isOpen ? strings.waterHeater.valveOpen : strings.waterHeater.valveClosed, this.dependency.name);
  }
}
