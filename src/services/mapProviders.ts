export interface MapProviderConfig {
  tileUrl: string;
  nominatimUrl: string;
  routingUrl: string;
}

const defaults: MapProviderConfig = {
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  nominatimUrl: 'https://nominatim.openstreetmap.org',
  routingUrl: 'https://router.project-osrm.org',
};

let providerConfigRequest: Promise<MapProviderConfig> | undefined;

export function getMapProviderConfig(): Promise<MapProviderConfig> {
  if (!providerConfigRequest) {
    const configUrl = new URL(`${import.meta.env.BASE_URL}map-providers.json`, window.location.origin);
    providerConfigRequest = fetch(configUrl, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return defaults;
        const config = await response.json() as Partial<MapProviderConfig>;
        return {
          tileUrl: typeof config.tileUrl === 'string' ? config.tileUrl : defaults.tileUrl,
          nominatimUrl: typeof config.nominatimUrl === 'string' ? config.nominatimUrl.replace(/\/+$/, '') : defaults.nominatimUrl,
          routingUrl: typeof config.routingUrl === 'string' ? config.routingUrl.replace(/\/+$/, '') : defaults.routingUrl,
        };
      })
      .catch(() => defaults);
  }
  return providerConfigRequest;
}
