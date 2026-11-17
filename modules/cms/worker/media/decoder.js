// Runtime-independent adapter. Pixel buffers are copied out and Wasm allocations are always freed.
export function makeDecoder(PhotonImage) {
  return (buffer) => {
    const image = PhotonImage.new_from_byteslice(new Uint8Array(buffer));
    try {
      return {
        width: image.get_width(),
        height: image.get_height(),
        data: image.get_raw_pixels(),
      };
    } finally {
      image.free();
    }
  };
}
