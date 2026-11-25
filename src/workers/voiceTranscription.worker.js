import { pipeline } from '@huggingface/transformers';

let transcriberPromise;
const MODEL_ID = 'onnx-community/whisper-tiny';

self.onmessage = async (event) => {
  const { audio, samplingRate } = event.data;
  try {
    if (!transcriberPromise) {
      self.postMessage({ type: 'status', message: 'Loading local Whisper model (first use downloads model files; later use is browser-cached)…' });
      transcriberPromise = (async () => {
        if (self.navigator.gpu) {
          try { return await pipeline('automatic-speech-recognition', MODEL_ID, { device: 'webgpu', dtype: 'fp16' }); }
          catch { self.postMessage({ type: 'status', message: 'WebGPU is unavailable for this model; using the CPU/WASM runtime…' }); }
        }
        return pipeline('automatic-speech-recognition', MODEL_ID, { device: 'wasm', dtype: 'q8' });
      })();
    }
    const pipe = await transcriberPromise;
    self.postMessage({ type: 'status', message: 'Transcribing locally in this browser…' });
    const result = await pipe(audio, { sampling_rate: samplingRate, chunk_length_s: 30, stride_length_s: 5 });
    self.postMessage({ type: 'complete', text: (result?.text || '').trim() });
  } catch (error) {
    transcriberPromise = undefined;
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Local transcription could not start.' });
  }
};
