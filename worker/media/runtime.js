import { PhotonImage } from "@cf-wasm/photon/workerd";
import { makeDecoder } from "./decoder.js";
export const decodeWebP = makeDecoder(PhotonImage);
