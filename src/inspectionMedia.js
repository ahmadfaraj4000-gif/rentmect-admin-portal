export const extensions = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/heic': 'heic', 'image/heif': 'heif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
};
export const isVideo = name => /\.(mp4|mov|webm)$/i.test(name);
const MB = 1024 ** 2;

export function validateMedia(file) {
  if (!Object.hasOwn(extensions, file.type) || !file.size) throw Error(file.name + ' is empty or unsupported.');
  const limit = file.type.startsWith('video/') ? 250 : 20;
  if (file.size > limit * MB) throw Error(file.name + ' exceeds ' + limit + ' MB.');
}

export async function prepareMedia(file, progress) {
  if (!file.type.startsWith('video/') || file.size <= 8 * MB) return file;
  // Keep small clips intact. Never silently drop an unsupported audio track.
  let input;
  try {
    const {Input, BlobSource, ALL_FORMATS, Conversion, Output, BufferTarget, Mp4OutputFormat} = await import('mediabunny');
    input = new Input({source: new BlobSource(file), formats: ALL_FORMATS});
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error('No video track');
    const duration = await input.computeDuration();
    const bitrate = Math.min(6000000, Math.floor(48 * MB * 8 / duration - 160000));
    if (bitrate < 2000000) throw Error('Clip too long to retain detail');
    const output = new Output({target: new BufferTarget(), format: new Mp4OutputFormat()});
    const conversion = await Conversion.init({
      input, output,
      video: {codec:'avc', bitrate, forceTranscode:true,
        ...(track.displayWidth > track.displayHeight
          ? {width: Math.min(track.displayWidth,1920)}
          : {height: Math.min(track.displayHeight,1920)})},
      audio: {codec:'aac', bitrate:128000},
    });
    if (!conversion.isValid || conversion.discardedTracks.length) throw Error('Unsupported tracks');
    conversion.onProgress = progress;
    await conversion.execute();
    const bytes = output.target.buffer;
    if (bytes?.byteLength && bytes.byteLength < file.size && bytes.byteLength <= 50 * MB)
      return new Blob([bytes], {type:'video/mp4'});
  } catch {
    // Some mobile browsers lack WebCodecs or an encoder for the source format.
  } finally { input?.dispose(); }
  if (file.size <= 50 * MB) return file;
  throw Error(file.name + ' could not be compressed to 50 MB on this device. Select a shorter clip.');
}
