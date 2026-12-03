import { CharacteristicValue, PlatformAccessory, PrimitiveTypes, Service } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { CharacteristicKey, HKCharacteristicKey, MQTTKey, MQTTKeys } from '../../model/enums.js';
import { AccessoryDependency, Mode } from '../../model/types.js';

import { SECOND } from '../../tools/time.js';

type ModeSwitch = { name: string, value: number, service: Service }

export type ModeSwitcherDependency = AccessoryDependency & {
  name: string,
  isDeviceAuth: boolean,
  setUpdateHandler: (mqttKeys: MQTTKeys, onUpdateHandler: OnUpdateHandler) => (void),
  onSet: (charKey: CharacteristicKey, mqttKeys: MQTTKeys, value: CharacteristicValue, publish: PrimitiveTypes, logString: string | undefined) => (void),
  publishPayload: (payload: Record<string, PrimitiveTypes>) => void,
}

function sanitizeModeName(text: string): string | undefined {
  const name = text.trim().replace(/\s+/g, ' ');

  if (!name) {
    return undefined;
  }

  if (name !== name.toUpperCase()) {
    return name;
  }

  return name
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
}

export class ModeSwitcherAccessoryAddon {

  private readonly modeSwitches = new Map<number, ModeSwitch>();

  private currentMode?: number;

  public static cleanupUnused(platformAccessory: PlatformAccessory, keepSubtypes: Set<string> = new Set()) {

    for (const service of [...platformAccessory.services]) {
      if (service.subtype?.startsWith(ModeSwitcherAccessoryAddon.name) && !keepSubtypes.has(service.subtype)) {
        platformAccessory.removeService(service);
      }
    }
  }

  constructor(private readonly dependency: ModeSwitcherDependency, mode: Mode, private enabled: boolean) {

    const keepSubtypes = new Set<string>();

    const enumText = mode.constraints?.enumText ?? [];
    enumText.forEach((text, value) => {

      const name = sanitizeModeName(text);
      if (name === undefined) {
        return;
      }
      
      // TODO
      //     if (name.toUpperCase() === 'OFF') {
      //       return;
      //     }

      const subtype = `${ModeSwitcherAccessoryAddon.name}_${value}`;

      let service = dependency.platformAccessory.getServiceById(dependency.Service.Switch, subtype);
      if (!service) {
        service = dependency.platformAccessory.addService(dependency.Service.Switch, name, subtype);
        service.addOptionalCharacteristic(dependency.Characteristic.ConfiguredName);
        service.setCharacteristic(dependency.Characteristic.ConfiguredName, name);
      }

      const modeSwitch = { name, value, service };
      this.modeSwitches.set(value, modeSwitch);

      service.getCharacteristic(dependency.Characteristic.On)
        .onGet(() => this.isOn(modeSwitch))
        .onSet(this.bindOnSetMode(modeSwitch));

      keepSubtypes.add(subtype);
    });
    
    ModeSwitcherAccessoryAddon.cleanupUnused(dependency.platformAccessory, keepSubtypes);

    if (this.modeSwitches.size === 0) {
      return;
    }

    this.dependency.setUpdateHandler(MQTTKeys(MQTTKey.MODE_D, MQTTKey.MODE_U), this.bindOnUpdateMode());
    this.dependency.setUpdateHandler(MQTTKeys(MQTTKey.ENABLED_D, MQTTKey.ENABLED_U), async (value: PrimitiveTypes) => {
      this.enabled = value === 1;
      this.updateModeSwitches();
    });

    this.currentMode = mode?.value;
    this.updateModeSwitches();
  }

  private isOn(modeSwitch: ModeSwitch): boolean {
    return this.enabled && this.currentMode === modeSwitch.value;
  }

  protected bindOnSetMode(modeSwitch: ModeSwitch) {
    
    return (async (value: CharacteristicValue) => {

      if (value === this.isOn(modeSwitch)) {
        return;
      }

      if (value !== true && this.isOn(modeSwitch)) {
        setTimeout(() => this.updateModeSwitches(), SECOND);
        return;
      }

      this.logIfDesired(strings.waterHeater.modeSet, `${modeSwitch.name} (${modeSwitch.value})`);

      this.currentMode = modeSwitch.value;
      this.dependency.publishPayload({ [this.dependency.isDeviceAuth ? MQTTKey.MODE_D : MQTTKey.MODE_U]: this.currentMode });

      this.enabled = true;

      const active = this.dependency.Characteristic.Active.ACTIVE;
      this.dependency.onSet(HKCharacteristicKey.Active, MQTTKeys(MQTTKey.ENABLED_D, MQTTKey.ENABLED_U), active, active, undefined);

      this.updateModeSwitches();

    }).bind(this);
  }

  private updateModeSwitches() {
    this.modeSwitches.forEach(modeSwitch => {
      modeSwitch.service.updateCharacteristic(this.dependency.Characteristic.On, this.isOn(modeSwitch));
    });
  }

  private bindOnUpdateMode(): OnUpdateHandler {
    return (async (value: PrimitiveTypes) => {

      if (typeof value !== 'number') {
        this.dependency.log.error(strings.accessory.badValue, this.dependency.name, 'number', 'Mode', `${JSON.stringify(value)}`);
        return;
      }

      if (value === this.currentMode) {
        return;
      }

      this.currentMode = value;
      this.updateModeSwitches();

      const modeSwitch = this.modeSwitches.get(value);
      const logValue = modeSwitch ? `${modeSwitch.name} (${value})` : value.toString();
      this.logIfDesired(strings.waterHeater.mode, logValue);

    }).bind(this);
  }

  protected logIfDesired(message: string, ...parameters: string[]): void {
  
    if (this.dependency.disableLogging && !this.dependency.debug) {
      return;
    }

    this.dependency.log.always(message, this.dependency.name, ...parameters);
  }
}