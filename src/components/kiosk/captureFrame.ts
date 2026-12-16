/** Encode the complete camera frame; the preview uses contain, so it shows the same area. */
export function captureFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  if (video.videoWidth < 1 || video.videoHeight < 1) {
    throw new Error('A câmera ainda não está pronta.');
  }
  const scale = Math.min(960 / video.videoWidth, 960 / video.videoHeight, 1);
  canvas.width = Math.max(64, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(64, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Não foi possível capturar a imagem.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  let quality = 0.82;
  let frame = canvas.toDataURL('image/jpeg', quality);
  while (frame.length > 333_000 && quality > 0.45) {
    quality -= 0.08;
    frame = canvas.toDataURL('image/jpeg', quality);
  }
  if (!frame.startsWith('data:image/jpeg;base64,') || frame.length > 333_000) {
    throw new Error('Não foi possível preparar a imagem da câmera.');
  }
  return frame;
}
