import axios, { AxiosRequestConfig, AxiosResponse, isAxiosError } from 'axios';
import { setTimeout as setTimeoutAsync } from 'node:timers/promises';

import { DeviceAuth, UserAuth } from './auth.js';

import { EquipmentType } from './enums.js';
import {
  DeviceDetails, DeviceTokenData, EnergyUsageResponse, EquipmentData,
  HealthResponse, LocationsResponse, UserTokenData, WaterHeaterData,
} from './types.js';

import { strings } from '../i18n/i18n.js';

import { RHEEMCONNECT_HOST, CLEARBLADE_KEY, CLEARBLADE_SECRET } from '../homebridge/settings.js';

import { Log } from '../tools/log.js';
import { DELAYS, HOUR, MINUTE, SECOND } from '../tools/time.js';

const BASE_HEADERS = {
  'ClearBlade-SystemKey': CLEARBLADE_KEY,
  'ClearBlade-SystemSecret': CLEARBLADE_SECRET,
  'Content-Type': 'application/json; charset=UTF-8',
};

const BASE_URL_V1 = `https://${RHEEMCONNECT_HOST}/api/v/1`;
const BASE_URL_V2 = `https://${RHEEMCONNECT_HOST}/api/v/2`;
const AUTH_USER_URL = `${BASE_URL_V1}/user/auth`;
const AUTH_DEVICE_URL = `${BASE_URL_V2}/devices/${CLEARBLADE_KEY}/auth`;
const LOCATIONS_URL = `${BASE_URL_V1}/code/${CLEARBLADE_KEY}/getUserDataForApp`;
const DYNAMIC_ACTION_URL = `${BASE_URL_V1}/code/${CLEARBLADE_KEY}/dynamicAction`;

const ENERGY_USAGE_POLL_INTERVAL = 30 * MINUTE;
const HEALTH_POLL_INTERVAL = 6 * HOUR;

const STATUS_POLL_INTERVAL = 15 * MINUTE;
const STATUS_POLL_INTERVAL_ALERT = 2 * MINUTE; // while there is an alert or the valve is closed
const STATUS_ALERT_DELAY = 30 * SECOND; // gives the valve time to finish moving

const HTTP_TIMEOUT = 10 * SECOND;

const HTTP_RETRY_CODES = [
  'EAI_AGAIN',    // DNS lookup temporarily failed
  'ECONNABORTED', // Connection aborted
  'ENOTFOUND',    // DNS host not found
  'ERR_NETWORK',  // General network error in Axios
  'ETIMEDOUT',    // Request timed out
  'ECONNREFUSED', // Connection refused by server
  429,          // Too Many Requests (rate limit)
  500,          // Internal Server Error
  502,          // Bad Gateway
  503,          // Service Unavailable
  504,          // Gateway Timeout
];

export type EconetApiDependency = {
  log: Log,
  email: string,
  password: string,
  devices: DeviceDetails[],
  disableLogging: boolean,
  debug: boolean,
}

export class EconetApi {

  private readonly log: Log;

  private readonly abortController = new AbortController();

  private userAuth?: UserAuth;
  private retryIndex: number = 0;

  private static instance?: EconetApi;

  private constructor(private readonly dependency: EconetApiDependency) {
    this.log = dependency.log;
  }

  public static async connect(dependency: EconetApiDependency): Promise<EquipmentData[] | undefined> {
    const api = new EconetApi(dependency);
    EconetApi.instance = api;

    api.userAuth = UserAuth.load(dependency.email);

    let shouldContinue = true;
    if (!api.userAuth || api.userAuth.isExpired) {
      shouldContinue = await api.authenticateUser() !== undefined;
    }

    if (!shouldContinue) {
      return;
    }

    const equipmentsData = await api.getLocations();
    if (!equipmentsData) {
      return;
    }

    for (const equipmentData of equipmentsData.values()) {
      const device = dependency.devices.find( (device) => device.serialNumber === equipmentData.serial_number);
      if (device !== undefined && device.ignore !== true && DeviceAuth.hasCredentials(device)) {
        const deviceAuth = DeviceAuth.load(device.serialNumber, dependency.email);
        if (deviceAuth === undefined || deviceAuth.isExpired) {
          await api.authenticateDevice(device);
        }
      }
    }

    return equipmentsData;
  }

  public static teardown() {
    EconetApi.instance?.abortController.abort();
    EconetApi.instance = undefined;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async httpRequest<T = any>(
    caller: string, 
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: any | undefined, 
    url: string, 
    ...parameters: (string|undefined)[]
  ):  Promise<T | undefined> {

    parameters.forEach(param => {
      url = url.replace('%s', param ?? '');
    });

    const config: AxiosRequestConfig = { timeout: HTTP_TIMEOUT, signal: this.abortController.signal };
    if (this.userAuth?.token && url !== AUTH_USER_URL) {
      const headers = { ...BASE_HEADERS, 'ClearBlade-UserToken': this.userAuth?.token };
      config.headers = headers;
    } else {
      config.headers = BASE_HEADERS;
    }

    try {

      let res: AxiosResponse<T>;
      if (data) {
        res = await axios.post(url, data, config);
      } else {
        res = await axios.get(url, config);
      }

      if (!res.data) {
        this.log.warning(`${caller}() —`, JSON.stringify(res.data));
        throw new Error(strings.http.noDataReceived);
      }

      this.log.ifDebug(`${caller}() —`, `${url.substring(BASE_URL_V1.length + 1)}${data ? ` ${JSON.stringify(data)}` : ''}`, `\n${JSON.stringify(res.data)}`);
      this.retryIndex = 0;

      return res.data;

    } catch (err: unknown) {
      return this.retryHTTPIfPossible<T>(err, caller, () => this.httpRequest<T>(caller, data, url, ...parameters));
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async retryHTTPIfPossible<T = any>(err: unknown, caller: string, retry: () => (Promise<T | undefined>)): Promise<T | undefined> {

    if (this.abortController.signal.aborted) {
      return undefined;
    }

    if (!isAxiosError(err)) {
      this.log.warning(`${caller}() —`, (err as Error).message);
      return undefined;
    }
  
    let shouldRetry = HTTP_RETRY_CODES.includes(err.code ?? -1) || HTTP_RETRY_CODES.includes(err.response?.status ?? -1);
    if (!shouldRetry || this.retryIndex >= DELAYS.length) {
      this.log.warning(`${caller}() —`, err.message);
    }

    if (caller !== this.authenticateUser.name && err.response?.status === 400 && this.retryIndex === 0) {
      shouldRetry = await this.authenticateUser() !== undefined;
    }

    if (!shouldRetry) {

      if (!this.abortController.signal.aborted && err.response?.status === 400) {
        this.userAuth = undefined;
        await UserAuth.reset();
      }

      this.log.error(strings.http.retryFailed, `${caller}()`);
      return undefined;
    }

    const retryDelay = DELAYS[Math.min(this.retryIndex, DELAYS.length - 1)];
    if (retryDelay <= MINUTE) {
      this.log.ifDebug(strings.http.retryInSeconds, retryDelay / SECOND);
    } else {
      this.log.ifDebug(strings.http.retryInMinutes, retryDelay / MINUTE);
    }

    try {
      await setTimeoutAsync(retryDelay, undefined, { signal: this.abortController.signal });
    } catch {
      // Nothing
    }    

    if (this.abortController.signal.aborted) {
      return undefined;
    }

    this.retryIndex += 1;

    return await retry();
  }

  public static async authenticateUser(): Promise<UserAuth | undefined> {
    return await EconetApi.instance?.authenticateUser();
  }

  private async authenticateUser(): Promise<UserAuth | undefined> {

    const data = { email: this.dependency.email, password: this.dependency.password };
    const tokenData = await this.httpRequest<UserTokenData>(this.authenticateUser.name, data, AUTH_USER_URL);

    if (!tokenData) {
      return;
    } 

    if (tokenData.options.success === false) {
      this.log.warning(tokenData.options.message);
      return;
    }
  
    this.userAuth = new UserAuth(tokenData);
    this.userAuth.save(this.dependency.email);

    if (!this.dependency.disableLogging) {
      this.log.always(strings.http.authSuccess);
    }

    return this.userAuth;
  }

  public static async authenticateDevice(device: DeviceDetails): Promise<DeviceAuth | undefined> {
    return await EconetApi.instance?.authenticateDevice(device);
  }

  private async authenticateDevice(device: DeviceDetails): Promise<DeviceAuth | undefined> {

    const data = { deviceName: device.deviceName, activeKey: device.activeKey };
    const tokenData = await this.httpRequest<DeviceTokenData>(this.authenticateDevice.name, data, AUTH_DEVICE_URL);

    if (!tokenData) {
      return;
    }
    
    return DeviceAuth.save(device.serialNumber, tokenData, this.dependency.email);
  }

  private async getLocations(): Promise<EquipmentData[] | undefined> {
      
    const data = { 'resource': 'friedrich' };

    const locationsData = await this.httpRequest<LocationsResponse>(this.getLocations.name, data, LOCATIONS_URL);
    if (!locationsData) {
      return;
    }
    
    const equipmentsData: EquipmentData[] = [];

    for (const location of locationsData.results.locations) {
      for (const equipmentData of location.equiptments) {

        if (equipmentData.device_type === undefined) {
          continue;
        }

        if (!this.validateEquipmentData(equipmentData)) {
          continue;
        }

        equipmentsData.push(equipmentData);

        if (equipmentData.device_type !== EquipmentType.THERMOSTAT || !Array.isArray(equipmentData.zoning_devices)) {
          continue;
        }

        equipmentData.zoning_devices.forEach(zoningEquipmentData => {
          if (this.validateEquipmentData(zoningEquipmentData)) {
            equipmentsData.push(zoningEquipmentData);
          }
        });
      }
    }

    return equipmentsData;
  }

  private validateEquipmentData(equipmentData: EquipmentData): boolean {

    if (!Object.values(EquipmentType).includes(equipmentData.device_type)) {  
      this.log.warning(strings.equipment.unsupported, equipmentData.device_type);
      return false;
    }

    if (equipmentData.serial_number === undefined) {
      this.log.warning(strings.equipment.missingSerial, equipmentData.device_type);
      return false;
    }

    return true;
  }

  private startPolling(interval: number, tick: () => (Promise<void>)) {

    let isUpdating = false;

    const update = async () => {

      if (isUpdating) {
        return;
      }

      isUpdating = true;
      try {
        await tick();
      } finally {
        isUpdating = false;
      }
    };

    update();
    const timeout = setInterval(update, interval);
    this.abortController.signal.addEventListener('abort', () => clearInterval(timeout), { once: true });
  }

  public static watchTotalEnergyUsage(equipmentData: EquipmentData, onUpdate: (total: number) => void) {
    EconetApi.instance?.watchTotalEnergyUsage(equipmentData, onUpdate);
  }

  private watchTotalEnergyUsage(equipmentData: EquipmentData, onUpdate: (total: number) => void) {
    this.startPolling(ENERGY_USAGE_POLL_INTERVAL, async () => {

      const data = {
        ACTION: 'waterheaterUsageReportView',
        device_name: equipmentData.device_name,
        serial_number: equipmentData.serial_number,
        start_date: '2000-01-01T00:00:00.000Z',
        end_date: new Date().toISOString(),
        usage_type: 'energyUsage',
      };

      const usageData = await this.httpRequest<EnergyUsageResponse>(this.watchTotalEnergyUsage.name, data, DYNAMIC_ACTION_URL);

      const usage = usageData?.results?.energy_usage?.data;
      if (!Array.isArray(usage)) {
        return;
      }

      const total = usage.reduce((total, entry) => total + (typeof entry.value === 'number' ? entry.value : 0), 0);
      if (total !== undefined) {
        onUpdate(total);
      }
    });
  }

  public static watchHealth(equipmentData: EquipmentData, onUpdate: (data: WaterHeaterData) => void) {
    EconetApi.instance?.watchHealth(equipmentData, onUpdate);
  }

  private watchHealth(equipmentData: EquipmentData, onUpdate: (data: WaterHeaterData) => void) {

    this.startPolling(HEALTH_POLL_INTERVAL, async () => {

      const data = {
        ACTION: 'waterheaterHealthView',
        device_name: equipmentData.device_name,
        serial_number: equipmentData.serial_number,
      };

      const healthResponse = await this.httpRequest<HealthResponse>(this.watchHealth.name, data, DYNAMIC_ACTION_URL);

      const healthData = healthResponse?.results?.data;
      if (!Array.isArray(healthData)) {
        return;
      }

      const updatedData: WaterHeaterData = { ...equipmentData };
      healthData.forEach( (entry) => {

        if (entry.value?.value !== undefined) {
          return;
        }

        switch (entry.name) {
        case '@TANK':
        case '@COMBUSTION':
          updatedData[entry.name] = entry.value;
          break;
        }
      });

      if (updatedData !== undefined) {
        onUpdate(updatedData);
      }
    });
  }

  /**
   * Rheem doesn't reliably push `@ALERTCOUNT` and `@VALVESTATUS` changes over MQTT, so re-read them over HTTP.
   * `onUpdate` returns true if the status needs attention, which makes the next check happen sooner.
   * Returns a function that requests a check shortly, e.g. after an alert arrives over MQTT.
   */
  public static watchStatus(equipmentData: EquipmentData, onUpdate: (data: EquipmentData) => boolean): () => void {
    return EconetApi.instance?.watchStatus(equipmentData, onUpdate) ?? (() => {});
  }

  private watchStatus(equipmentData: EquipmentData, onUpdate: (data: EquipmentData) => boolean): () => void {

    const signal = this.abortController.signal;

    let timeout: NodeJS.Timeout | undefined;
    let isUpdating = false;
    let checkAgain = false;
    let needsAttention = false; // kept if a check fails, so a failure during an alert is retried soon

    const schedule = (delay: number, tick: () => (Promise<void>)) => {
      clearTimeout(timeout);
      if (!signal.aborted) {
        timeout = setTimeout(tick, delay);
      }
    };

    const update = async () => {

      isUpdating = true;
      try {
        const latest = (await this.getLocations())?.find( (data) => data.serial_number === equipmentData.serial_number);
        if (latest !== undefined && !signal.aborted) {
          needsAttention = onUpdate(latest);
        }
      } catch (err) {
        this.log.warning(`${this.watchStatus.name}() —`, (err as Error).message);
      } finally {
        isUpdating = false;
      }

      const delay = checkAgain ? STATUS_ALERT_DELAY : needsAttention ? STATUS_POLL_INTERVAL_ALERT : STATUS_POLL_INTERVAL;
      checkAgain = false;
      schedule(delay, update);
    };

    signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });

    schedule(STATUS_POLL_INTERVAL, update);

    return () => {
      needsAttention = true;
      if (isUpdating) {
        checkAgain = true;
      } else {
        schedule(STATUS_ALERT_DELAY, update);
      }
    };
  }
}
