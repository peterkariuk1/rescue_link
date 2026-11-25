import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';

type Props = { onTranscript: (text: string) => void };
type WorkerMessage = { type: 'status' | 'complete' | 'error'; message?: string; text?: string };

export function VoiceVitalsRecorder({ onTranscript }: Props) {
  const worker = useRef<Worker | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const maximumDurationTimer = useRef<number | undefined>();
  const chunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState('Optional: record a short note. Audio is processed locally in your browser.');
  const [error, setError] = useState('');

  useEffect(() => () => { if (recorder.current?.state === 'recording') recorder.current.stop(); if (maximumDurationTimer.current) window.clearTimeout(maximumDurationTimer.current); stream.current?.getTracks().forEach((track) => track.stop()); worker.current?.terminate(); }, []);

  const transcribe = async (blob: Blob) => {
    if (!worker.current) {
      try { worker.current = new Worker(new URL('../../workers/voiceTranscription.worker.js', import.meta.url), { type: 'module' }); }
      catch { setError('This browser could not start local transcription. Manual vitals entry is still available.'); return; }
      worker.current.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const message = event.data;
        if (message.type === 'status') setStatus(message.message || 'Processing locally…');
        if (message.type === 'complete') { if (message.text) onTranscript(message.text); else setError('No speech was recognized. You can edit the transcript or enter vitals manually.'); setProcessing(false); setStatus('Ready for another recording.'); }
        if (message.type === 'error') { setError(`Local transcription could not run: ${message.message || 'unknown error'}. Manual vitals entry is still available.`); setProcessing(false); }
      };
    }
    setProcessing(true); setError(''); setStatus('Preparing audio for local transcription…');
    let context: AudioContext | undefined;
    try {
      context = new AudioContext({ sampleRate: 16000 });
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const channel = buffer.getChannelData(0);
      const targetRate = 16000;
      const targetLength = Math.floor(channel.length * targetRate / buffer.sampleRate);
      const copy = new Float32Array(targetLength);
      for (let index = 0; index < targetLength; index += 1) {
        const position = index * buffer.sampleRate / targetRate;
        const left = Math.floor(position);
        const fraction = position - left;
        copy[index] = channel[left] * (1 - fraction) + (channel[Math.min(left + 1, channel.length - 1)] || 0) * fraction;
      }
      worker.current.postMessage({ audio: copy, samplingRate: targetRate }, [copy.buffer]);
    } catch (cause) {
      setProcessing(false); setError(cause instanceof Error ? `Audio could not be prepared: ${cause.message}` : 'Audio could not be prepared. Manual entry is available.');
    } finally { await context?.close(); }
  };

  const start = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('Microphone recording is not supported by this browser. Manual vitals entry remains available.'); return; }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media; chunks.current = [];
      const preferred = ['audio/webm;codecs=opus', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      recorder.current = new MediaRecorder(media, preferred ? { mimeType: preferred } : undefined);
      recorder.current.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      recorder.current.onstop = () => { media.getTracks().forEach((track) => track.stop()); stream.current = null; void transcribe(new Blob(chunks.current, { type: recorder.current?.mimeType || 'audio/webm' })); };
      recorder.current.start(); setRecording(true); setStatus('Recording… speak clearly, then stop to transcribe. Maximum recording length is 60 seconds.');
      maximumDurationTimer.current = window.setTimeout(() => { if (recorder.current?.state === 'recording') stop(); }, 60000);
    } catch (cause) { setError(cause instanceof Error && cause.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow microphone access or enter vitals manually.' : 'Microphone could not be opened. Enter vitals manually.'); }
  };
  const stop = () => { if (maximumDurationTimer.current) window.clearTimeout(maximumDurationTimer.current); if (recorder.current?.state === 'recording') { recorder.current.stop(); setRecording(false); setStatus('Recording stopped. Preparing local transcription…'); } };

  return <section className="rounded-xl border border-navy-100 bg-navy-50/50 p-3" aria-label="Optional voice input"><div className="flex flex-wrap items-center gap-2"><Button type="button" variant={recording ? 'danger' : 'secondary'} disabled={processing} onClick={recording ? stop : start}>{processing ? <Loader2 size={16} className="animate-spin" /> : recording ? <Square size={15} /> : <Mic size={16} />}{recording ? 'Stop recording' : processing ? 'Processing' : 'Record vitals or observations'}</Button>{recording && <span className="flex items-center gap-1.5 text-sm font-medium text-red-700"><span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />Recording</span>}<span className="text-xs text-navy-600" role="status">{status}</span></div>{error && <p className="mt-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900" role="alert">{error}</p>}<p className="mt-2 text-[11px] text-navy-500">First use downloads the open-source Whisper tiny model into browser cache. Transcription runs on this device; no audio is sent to a transcription service. Do not record identifying details if device privacy is uncertain.</p></section>;
}
