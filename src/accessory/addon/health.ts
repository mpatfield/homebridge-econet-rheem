import { Characteristic, CharacteristicValue } from 'homebridge';

import { strings } from '../../i18n/i18n.js';

import { CharacteristicKey, CustomCharacteristicKey } from '../../model/enums.js';
import { EconetApi } from '../../model/http.js';
import { WaterHeaterData } from '../../model/types.js';

export type HealthDependency = {
  setupCharacteristic: (characteristicKey: CharacteristicKey, startingValue: CharacteristicValue) => Characteristic | undefined,
  onUpdate(key: CharacteristicKey, value: CharacteristicValue, logString: string | undefined): boolean,
}

export class HealthAccessoryAddon {

  private element?: number;
  private compressor?: number;

  constructor(dependency: HealthDependency, data: WaterHeaterData) {

    this.element = data['@TANK']?.value;
    if (this.element !== undefined) {
      dependency.setupCharacteristic(
        CustomCharacteristicKey.ElementHealth,
        this.element,
      );
    }

    this.compressor = data['@COMBUSTION']?.value;
    if (this.compressor !== undefined) {
      dependency.setupCharacteristic(
        CustomCharacteristicKey.CompressorHealth,
        this.compressor,
      );
    }

    EconetApi.watchHealth(data, (update) => {

      this.element = update['@TANK']?.value;
      if (this.element !== undefined) {
        const logString = strings.waterHeater.elementHealth.replace('%d', this.element.toString());
        dependency.onUpdate(CustomCharacteristicKey.ElementHealth, this.element, logString);
      }

      this.compressor = update['@COMBUSTION']?.value;
      if (this.compressor !== undefined) {
        const logString = strings.waterHeater.compressorHealth.replace('%d', this.compressor.toString());
        dependency.onUpdate(CustomCharacteristicKey.CompressorHealth, this.compressor, logString);
      }
    });
  }
}
