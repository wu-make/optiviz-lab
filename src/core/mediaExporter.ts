/**
 * Zero-backend browser Canvas WebM Video Recorder (for PPT slides, Bilibili, Xiaohongshu).
 */
export class CanvasVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private timerId: number | null = null;

  public isRecording(): boolean {
    return this.recorder !== null && this.recorder.state === 'recording';
  }

  public start(
    canvas: HTMLCanvasElement,
    durationSec: number,
    filename: string,
    onTick: (remainSec: number) => void,
    onDone: () => void
  ): boolean {
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      return false;
    }

    try {
      const stream = canvas.captureStream(30);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      this.chunks = [];
      this.recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
      this.recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };
      this.recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        this.cleanup();
        onDone();
      };

      this.recorder.start(120);
      let remain = durationSec;
      onTick(remain);
      this.timerId = window.setInterval(() => {
        remain--;
        if (remain <= 0) {
          this.stop();
        } else {
          onTick(remain);
        }
      }, 1000);
      return true;
    } catch {
      this.cleanup();
      return false;
    }
  }

  public stop(): void {
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.stop();
    } else {
      this.cleanup();
    }
  }

  private cleanup(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.recorder = null;
    this.chunks = [];
  }
}
