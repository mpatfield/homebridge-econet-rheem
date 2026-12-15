import { PlatformAccessory, PrimitiveTypes, Service } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { MQTTKey, MQTTKeys } from '../../model/enums.js';
import { AccessoryDependency } from '../../model/types.js';

const VALVE_TITLE_PREFIX = 'Shut-OFF Valve - ';

export type ShutOffValveDependency = AccessoryDependency & {
  name: string,
  setUpdateHandler: (mqttKeys: MQTTKeys, onUpdateHandler: OnUpdateHandler) => (void),
}

export class ShutOffValveAccessoryAddon {

  private readonly service: Service;

  public static cleanupUnused(platformAccessory: PlatformAccessory) {

    for (const service of [...platformAccessory.services]) {
      if (service.subtype === ShutOffValveAccessoryAddon.name) {
        platformAccessory.removeService(service);
      }
    }
  }

  public static isOpen(valveStatus: unknown): boolean | undefined {

    if (typeof valveStatus !== 'object' || valveStatus === null || !('title' in valveStatus)) {
      return;
    }

    const title = valveStatus.title;
    if (typeof title !== 'string' || !title.startsWith(VALVE_TITLE_PREFIX)) {
      return;
    }

    switch (title.substring(VALVE_TITLE_PREFIX.length).trim().toLowerCase()) {
    case 'open':
      return true;
    case 'closed':
      return false;
    }
  }

  constructor(private readonly dependency: ShutOffValveDependency, isOpen: boolean) {

    const subtype = ShutOffValveAccessoryAddon.name;
    const name = strings.waterHeater.valve;

    let service = dependency.platformAccessory.getServiceById(dependency.Service.ContactSensor, subtype);
    if (!service) {
      service = dependency.platformAccessory.addService(dependency.Service.ContactSensor, name, subtype);
      service.addOptionalCharacteristic(dependency.Characteristic.ConfiguredName);
      service.setCharacteristic(dependency.Characteristic.ConfiguredName, name);
    }

    this.service = service;
    this.update(isOpen, false);

    dependency.setUpdateHandler(MQTTKeys(MQTTKey.UNKNOWN, MQTTKey.VALVE_STATUS_U), async (_value: PrimitiveTypes, rawValue: unknown) => {
      const isOpen = ShutOffValveAccessoryAddon.isOpen(rawValue);
      if (isOpen !== undefined) {
        this.update(isOpen);
      }
    });
  }

  private update(isOpen: boolean, log: boolean = true) {

    const { ContactSensorState } = this.dependency.Characteristic;
    const state = isOpen ? ContactSensorState.CONTACT_NOT_DETECTED : ContactSensorState.CONTACT_DETECTED;
    if (this.service.getCharacteristic(ContactSensorState).value === state) {
      return;
    }

    this.service.updateCharacteristic(ContactSensorState, state);

    if (log) {
      this.logIfDesired(isOpen ? strings.waterHeater.valveOpen : strings.waterHeater.valveClosed);
    }
  }

  protected logIfDesired(message: string, ...parameters: string[]): void {

    if (this.dependency.disableLogging && !this.dependency.debug) {
      return;
    }

    this.dependency.log.always(message, this.dependency.name, ...parameters);
  }
}
