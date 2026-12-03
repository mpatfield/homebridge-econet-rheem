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

// Element and compressor health, as percentages on the water heater service. Only the user connection reports them.
export class HealthAccessoryAddon {

  constructor(dependency: HealthDependency, data: WaterHeaterData, enabled: boolean) {

    const healths = [
      { key: CustomCharacteristicKey.ElementHealth, value: data['@TANK']?.value, mqttKey: MQTTKey.ELEMENT_HEALTH_U,
        logTemplate: strings.waterHeater.elementHealth },
      { key: CustomCharacteristicKey.CompressorHealth, value: data['@COMBUSTION']?.value, mqttKey: MQTTKey.COMPRESSOR_HEALTH_U,
        logTemplate: strings.waterHeater.compressorHealth },
    ];

    for (const { key, value, mqttKey, logTemplate } of healths) {

      // Setting up with unknown keys removes the characteristic
      const available = enabled && typeof value === 'number';
      const mqttKeys = MQTTKeys(MQTTKey.UNKNOWN, available ? mqttKey : MQTTKey.UNKNOWN);

      dependency.setup(key, available ? value : 0, mqttKeys, dependency.bindOnUpdateNumeric(key, logTemplate));
    }
  }
}
