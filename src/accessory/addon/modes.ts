import { CharacteristicValue, PlatformAccessory, PrimitiveTypes, Service } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { CharacteristicKey, HKCharacteristicKey, MQTTKey, MQTTKeys } from '../../model/enums.js';
import { AccessoryDependency, Mode } from '../../model/types.js';

import { debounce } from '../../tools/debounce.js';
import { SECOND } from '../../tools/time.js';

// @MODE numbers only the modes a unit offers, but WHTRCNFG numbers them the same on every unit.
// Names are matched by prefix because the wording varies, e.g. "Energy Saver" and "ENERGY SAVING".
const DEVICE_MODES: [prefix: string, value: number][] = [
  ['ENERGY SAV', 1],
  ['HEAT PUMP', 2],
  ['HIGH DEMAND', 3],
  ['ELECTRIC', 4],
];

// Vacation is a separate VACA_NET flag, whatever WHTRCNFG is
const VACATION = 'VACATION';
const VACATION_ON = 2;
const VACATION_OFF = 0;

type ModeSwitch = { name: string, value: number, deviceMode?: number | typeof VACATION, service: Service }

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

function getDeviceMode(name: string): number | typeof VACATION | undefined {
  const upperName = name.toUpperCase();
  return upperName.startsWith(VACATION) ? VACATION : DEVICE_MODES.find(([prefix]) => upperName.startsWith(prefix))?.[1];
}

export class ModeSwitcherAccessoryAddon {

  private readonly modeSwitches = new Map<number, ModeSwitch>();

  private currentMode?: number;

  private deviceMode?: number;
  private isVacation = false;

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

      // Off is covered by the Active characteristic
      if (name.toUpperCase() === 'OFF') {
        return;
      }

      const deviceMode = getDeviceMode(name);
      if (dependency.isDeviceAuth && deviceMode === undefined) {
        return;
      }

      const subtype = `${ModeSwitcherAccessoryAddon.name}_${value}`;

      let service = dependency.platformAccessory.getServiceById(dependency.Service.Switch, subtype);
      if (!service) {
        service = dependency.platformAccessory.addService(dependency.Service.Switch, name, subtype);
        service.addOptionalCharacteristic(dependency.Characteristic.ConfiguredName);
        service.setCharacteristic(dependency.Characteristic.ConfiguredName, name);
      }

      const modeSwitch = { name, value, deviceMode, service };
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

    this.currentMode = mode.value;

    if (dependency.isDeviceAuth) {
      this.setDeviceState();
      this.dependency.setUpdateHandler(MQTTKeys(MQTTKey.MODE_D, MQTTKey.UNKNOWN), this.bindOnUpdateDevice(value => this.deviceMode = value));
      this.dependency.setUpdateHandler(MQTTKeys(MQTTKey.VACATION_D, MQTTKey.UNKNOWN),
        this.bindOnUpdateDevice(value => this.isVacation = value !== VACATION_OFF));
    } else {
      this.dependency.setUpdateHandler(MQTTKeys(MQTTKey.UNKNOWN, MQTTKey.MODE_U), this.bindOnUpdateMode());
    }

    this.dependency.setUpdateHandler(MQTTKeys(MQTTKey.ENABLED_D, MQTTKey.ENABLED_U), async (value: PrimitiveTypes) => {
      this.enabled = value === 1;
      this.updateModeSwitches();
    });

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
      this.setDeviceState();
      this.dependency.publishPayload(this.getPayload(modeSwitch));

      this.enabled = true;

      const active = this.dependency.Characteristic.Active.ACTIVE;
      this.dependency.onSet(HKCharacteristicKey.Active, MQTTKeys(MQTTKey.ENABLED_D, MQTTKey.ENABLED_U), active, active, undefined);

      this.updateModeSwitches();

    }).bind(this);
  }

  private getPayload(modeSwitch: ModeSwitch): Record<string, PrimitiveTypes> {

    if (!this.dependency.isDeviceAuth) {
      return { [MQTTKey.MODE_U]: modeSwitch.value };
    }

    if (modeSwitch.deviceMode === VACATION) {
      return { [MQTTKey.VACATION_D]: VACATION_ON };
    }

    return { [MQTTKey.MODE_D]: modeSwitch.deviceMode!, [MQTTKey.VACATION_D]: VACATION_OFF };
  }

  private setDeviceState() {
    const deviceMode = this.currentMode === undefined ? undefined : this.modeSwitches.get(this.currentMode)?.deviceMode;
    this.isVacation = deviceMode === VACATION;
    this.deviceMode = deviceMode === VACATION ? undefined : deviceMode;
  }

  private updateModeSwitches() {
    this.modeSwitches.forEach(modeSwitch => {
      modeSwitch.service.updateCharacteristic(this.dependency.Characteristic.On, this.isOn(modeSwitch));
    });
  }

  private bindOnUpdateMode(): OnUpdateHandler {
    return (async (value: PrimitiveTypes) => {

      if (!this.isNumber(value)) {
        return;
      }

      this.onModeChanged(value, value.toString());

    }).bind(this);
  }

  private bindOnUpdateDevice(setState: (value: number) => void): OnUpdateHandler {
    return (async (value: PrimitiveTypes) => {

      if (!this.isNumber(value)) {
        return;
      }

      setState(value);

      // A mode change can update both keys, so wait for the second before switching
      debounce(`${this.dependency.platformAccessory.UUID}_mode`, () => {
        const deviceMode = this.isVacation ? VACATION : this.deviceMode;
        const modeSwitch = [...this.modeSwitches.values()].find(modeSwitch => modeSwitch.deviceMode === deviceMode);
        this.onModeChanged(modeSwitch?.value, `${deviceMode}`);
      });

    }).bind(this);
  }

  private isNumber(value: PrimitiveTypes): value is number {

    if (typeof value === 'number') {
      return true;
    }

    this.dependency.log.error(strings.accessory.badValue, this.dependency.name, 'number', 'Mode', `${JSON.stringify(value)}`);
    return false;
  }

  private onModeChanged(value: number | undefined, unknownName: string) {

    if (value === this.currentMode) {
      return;
    }

    this.currentMode = value;
    this.updateModeSwitches();

    const modeSwitch = value === undefined ? undefined : this.modeSwitches.get(value);
    this.logIfDesired(strings.waterHeater.mode, modeSwitch ? `${modeSwitch.name} (${value})` : unknownName);
  }

  protected logIfDesired(message: string, ...parameters: string[]): void {
  
    if (this.dependency.disableLogging && !this.dependency.debug) {
      return;
    }

    this.dependency.log.always(message, this.dependency.name, ...parameters);
  }
}