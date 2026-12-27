export interface RadioStation {
  id: string;
  name: string;
  url: string;
  type: string;
}

export const RADIO_STATIONS: RadioStation[];

export function stationByUrl(url: unknown): RadioStation | null;
