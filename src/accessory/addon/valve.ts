import { PlatformAccessory, Service } from 'homebridge';

import { strings } from '../../i18n/i18n.js';

import { AccessoryDependency } from '../../model/types.js';

const VALVE_TITLE_PREFIX = 'Shut-OFF Valve - ';

export type ShutOffValveDependency = AccessoryDependency & {
  name: string,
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

  // The valve state is only in @VALVESTATUS's title, e.g. "Shut-OFF Valve - Open"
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
    const name = strings.waterHeater.shutOffValve;

    let service = dependency.platformAccessory.getServiceById(dependency.Service.ContactSensor, subtype);
    if (!service) {
      service = dependency.platformAccessory.addService(dependency.Service.ContactSensor, name, subtype);
      service.addOptionalCharacteristic(dependency.Characteristic.ConfiguredName);
      service.setCharacteristic(dependency.Characteristic.ConfiguredName, name);
    }

    this.service = service;
    this.update(isOpen, false);
  }

  public update(isOpen: boolean, log: boolean = true) {

    // The contact sensor reads "Open" or "Closed" the same as the valve
    const { ContactSensorState } = this.dependency.Characteristic;
    const state = isOpen ? ContactSensorState.CONTACT_NOT_DETECTED : ContactSensorState.CONTACT_DETECTED;
    if (this.service.getCharacteristic(ContactSensorState).value === state) {
      return;
    }

    this.service.updateCharacteristic(ContactSensorState, state);

    if (log) {
      this.logIfDesired(isOpen ? strings.waterHeater.shutOffValveOpen : strings.waterHeater.shutOffValveClosed);
    }
  }

  protected logIfDesired(message: string, ...parameters: string[]): void {

    if (this.dependency.disableLogging && !this.dependency.debug) {
      return;
    }

    this.dependency.log.always(message, this.dependency.name, ...parameters);
  }
}
