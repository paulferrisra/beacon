'use strict';

/**
 * Fork: the radio stations on the Music tab. The browser shows them and the
 * proxy policy lets a speaker play these exact addresses and no others.
 */
const RADIO_STATIONS = [
  { id: 'p1', name: 'P1', url: 'https://live1.sr.se/p1-mp3-192', type: 'audio/mpeg' },
  { id: 'abc-newsradio', name: 'ABC NewsRadio', url: 'https://abc.streamguys1.com/live/newsradio/icecast.audio', type: 'audio/aac' },
];

function stationByUrl(url) {
  return RADIO_STATIONS.find((station) => station.url === url) || null;
}

module.exports = { RADIO_STATIONS, stationByUrl };
