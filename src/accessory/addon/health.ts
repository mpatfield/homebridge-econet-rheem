import { Characteristic, CharacteristicValue } from 'homebridge';

import { OnUpdateHandler } from '../abstract/base.js';

import { strings } from '../../i18n/i18n.js';

import { CharacteristicKey, CustomCharacteristicKey, MQTTKey, MQTTKeys } from '../../model/enums.js';
import { WaterHeaterData } from '../../model/types.js';

export type HealthDependency = {
  setup: (characteristicKey: CharacteristicKey, startingValue: CharacteristicValue, mqttKeys: MQTTKeys, onUpdateHandler: OnUpdateHandler)
    => Characteristic | undefined,
  bindOnUpdateNumeric: (charKey: CharacteristicKey, logTemplate: string) => OnUpdateHandler,
}

export class HealthAccessoryAddon {

  constructor(dependency: HealthDependency, data: WaterHeaterData) {

    const elementHealth = data['@TANK']?.value;
    if (elementHealth !== undefined) {
      dependency.setup(
        CustomCharacteristicKey.ElementHealth,
        elementHealth,
        MQTTKeys(MQTTKey.UNKNOWN, MQTTKey.ELEMENT_HEALTH_U),
        dependency.bindOnUpdateNumeric(CustomCharacteristicKey.ElementHealth, strings.waterHeater.elementHealth));
    }

    const compressorHealth = data['@COMBUSTION']?.value;
    if (compressorHealth !== undefined) {
      dependency.setup(
        CustomCharacteristicKey.CompressorHealth,
        compressorHealth,
        MQTTKeys(MQTTKey.UNKNOWN, MQTTKey.COMPRESSOR_HEALTH_U),
        dependency.bindOnUpdateNumeric(CustomCharacteristicKey.CompressorHealth, strings.waterHeater.compressorHealth),
      );
    }
  }
}
