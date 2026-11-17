import { useEffect, useRef, useState } from "react";
import MediaLibrary from "./MediaLibrary";
import type { MediaItem } from "./media-client";
export default function MediaPicker({
  onSelect,
  onClose,
}: {
  onSelect: (item: MediaItem, alt: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const close = () => {
    if (busy) return;
    if (
      dirty &&
      !confirm(
        "Close the image picker with an upload or description not saved?",
      )
    )
      return;
    onClose();
  };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const value = dialog.current;
    value?.showModal();
    return () => {
      value?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="cms-media-dialog"
      aria-labelledby="media-picker-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="media-picker-title">Choose an image</h2>
        <button type="button" disabled={busy} onClick={close}>
          Close image picker
        </button>
      </header>
      <MediaLibrary
        onBusy={setBusy}
        onDirty={setDirty}
        onSelect={(item, alt) => {
          onSelect(item, alt);
          onClose();
        }}
      />
    </dialog>
  );
}
