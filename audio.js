/* Achterstevoren – audiohulpfuncties (geen afhankelijkheden). */
(function (global) {
  'use strict';

  var ua = global.navigator ? global.navigator.userAgent : '';
  var isApple = /iP(hone|ad|od)/.test(ua) ||
    (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|Android|Edg/.test(ua));

  /** Kies een opnameformaat dat deze browser ondersteunt ('' = browserstandaard). */
  function pickMimeType() {
    var MR = global.MediaRecorder;
    if (!MR || typeof MR.isTypeSupported !== 'function') return '';
    // Safari: mp4/AAC wordt betrouwbaar gedecodeerd. Chrome/Firefox: webm/opus.
    var candidates = isApple
      ? ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    for (var i = 0; i < candidates.length; i++) {
      if (MR.isTypeSupported(candidates[i])) return candidates[i];
    }
    return '';
  }

  /** decodeAudioData met zowel de promise- als de oudere callbackvorm (Safari). */
  function decode(ctx, arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var p = ctx.decodeAudioData(arrayBuffer, resolve, function (err) {
        reject(err || Object.assign(new Error('Decoderen mislukt'), { name: 'EncodingError' }));
      });
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  /** Nieuwe AudioBuffer met de samples van elk kanaal in omgekeerde volgorde. */
  function reverseBuffer(ctx, buffer) {
    var out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    for (var ch = 0; ch < buffer.numberOfChannels; ch++) {
      var src = buffer.getChannelData(ch);
      var dst = out.getChannelData(ch);
      var n = src.length;
      for (var i = 0; i < n; i++) dst[i] = src[n - 1 - i];
    }
    return out;
  }

  /**
   * Knip stilte aan begin en eind weg (met een kleine marge), zodat de
   * omgekeerde versie niet begint met de stilte van vóór het stoppen.
   * Geeft { buffer, silent } terug; silent = er is vrijwel niets opgenomen.
   */
  function trimSilence(ctx, buffer, opts) {
    opts = opts || {};
    var padding = opts.padding != null ? opts.padding : 0.12;
    var silenceLevel = opts.silenceLevel != null ? opts.silenceLevel : 0.003;
    var chans = [];
    for (var c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
    var n = buffer.length;

    var peak = 0;
    for (c = 0; c < chans.length; c++) {
      var d = chans[c];
      for (var i = 0; i < n; i++) {
        var a = d[i] < 0 ? -d[i] : d[i];
        if (a > peak) peak = a;
      }
    }
    if (peak < silenceLevel) return { buffer: buffer, silent: true };

    var thr = Math.max(silenceLevel, peak * 0.06);
    var loud = function (idx) {
      for (var k = 0; k < chans.length; k++) {
        var v = chans[k][idx];
        if (v > thr || v < -thr) return true;
      }
      return false;
    };
    var first = 0;
    while (first < n && !loud(first)) first++;
    var last = n - 1;
    while (last > first && !loud(last)) last--;

    var pad = Math.round(padding * buffer.sampleRate);
    var start = Math.max(0, first - pad);
    var end = Math.min(n, last + 1 + pad);
    if (start === 0 && end === n) return { buffer: buffer, silent: false };

    var out = ctx.createBuffer(buffer.numberOfChannels, end - start, buffer.sampleRate);
    for (c = 0; c < chans.length; c++) out.getChannelData(c).set(chans[c].subarray(start, end));
    return { buffer: out, silent: false };
  }

  global.AudioTools = {
    isApple: isApple,
    pickMimeType: pickMimeType,
    decode: decode,
    reverseBuffer: reverseBuffer,
    trimSilence: trimSilence
  };
})(window);
