import { Formats, Perms, Units, WithUUID } from 'homebridge';

import { strings } from '../../i18n/i18n.js';

import { CharacteristicKey, CustomCharacteristicKey } from '../../model/enums.js';
import { CharacteristicType } from '../../model/types.js';

let CustomCharacteristicKeys: Set<CustomCharacteristicKey> | undefined;
export function isCustomCharacteristic(key: CharacteristicKey): key is CustomCharacteristicKey {

  if (CustomCharacteristicKeys === undefined) {
    CustomCharacteristicKeys = new Set(Object.values(CustomCharacteristicKey));
  }

  return CustomCharacteristicKeys.has(key as CustomCharacteristicKey);
}

const CustomCharacteristics: Record<string, unknown> = {};
export function CustomCharacteristic(key: CustomCharacteristicKey, Characteristic: CharacteristicType) {

  if (CustomCharacteristics[key] === undefined) {

    const char = new Custom(key);

    CustomCharacteristics[key] = class extends Characteristic {
      constructor () {
        super(char.name, char.uuid, {
          format: char.format,
          perms: [ Perms.PAIRED_READ, Perms.NOTIFY ],
          unit: char.units,
        });
        this.value = this.getDefaultValue();
      }
    };

    (CustomCharacteristics[key] as WithUUID<string>).UUID = char.uuid;
  }

  return CustomCharacteristics[key];
}

class Custom {

  constructor(private readonly key: CustomCharacteristicKey) {
  }

  get name(): string {
    switch (this.key) {
    case CustomCharacteristicKey.AlarmDescription:
    case CustomCharacteristicKey.RecoveryRate:
      return '';
    case CustomCharacteristicKey.AmbientTemperature:
      return strings.characteristic.ambientTemperature;
    case CustomCharacteristicKey.CompressorHealth:
      return strings.characteristic.compressorHealth;
    case CustomCharacteristicKey.ElementHealth:
      return strings.characteristic.elementHealth;
    case CustomCharacteristicKey.HotWaterAvailable:
      return strings.characteristic.hotWaterAvailable;
    case CustomCharacteristicKey.TemperatureDelta:
      return strings.characteristic.TemperatureDelta;
    }
  }

  get uuid(): string {
    switch (this.key) {
    case CustomCharacteristicKey.AlarmDescription:
      return '';
    case CustomCharacteristicKey.AmbientTemperature:
      return 'e9638ce8-19ad-468f-a4e8-a65042137a5f';
    case CustomCharacteristicKey.CompressorHealth:
      return '6fca6eb9-362e-4e90-9450-9b3b60f1151c';
    case CustomCharacteristicKey.ElementHealth:
      return 'b74c7021-86b6-4aaa-9793-6aeb7c7e89d5';
    case CustomCharacteristicKey.HotWaterAvailable:
      return 'f127b4a0-6d4b-48fd-8533-f5f4001152f2';
    case CustomCharacteristicKey.RecoveryRate:
      return '794fae1a-8f69-4c50-8b40-b135216f79dd';
    case CustomCharacteristicKey.TemperatureDelta:
      return 'e714a41b-718a-4488-a950-a1f0ea57b221';
    }
  }

  get format(): Formats {
    switch (this.key) {
    case CustomCharacteristicKey.AlarmDescription:
    case CustomCharacteristicKey.AmbientTemperature:
    case CustomCharacteristicKey.CompressorHealth:
    case CustomCharacteristicKey.ElementHealth:
    case CustomCharacteristicKey.HotWaterAvailable:
    case CustomCharacteristicKey.RecoveryRate:
      return Formats.UINT32;
    case CustomCharacteristicKey.TemperatureDelta:
      return Formats.FLOAT;
    }
  }

  get units(): string {
    switch (this.key) {
    case CustomCharacteristicKey.AlarmDescription:
    case CustomCharacteristicKey.RecoveryRate:
      return '';
    case CustomCharacteristicKey.AmbientTemperature:
      return Units.CELSIUS;
    case CustomCharacteristicKey.CompressorHealth:
    case CustomCharacteristicKey.ElementHealth:
    case CustomCharacteristicKey.HotWaterAvailable:
      return '%';
    case CustomCharacteristicKey.TemperatureDelta:
      return strings.characteristic.TemperatureDeltaUnits;
    }
  }
}