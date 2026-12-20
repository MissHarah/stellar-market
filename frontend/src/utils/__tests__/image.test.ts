/**
 * Covers #1558: createImagePreview resolves with a data URL for the file's
 * contents and rejects when the FileReader fails.
 * Covers #1995: resizeImage proportional scaling, error path, and missing
 * canvas context.
 */

import { createImagePreview, resizeImage } from '../image';

const OriginalFileReader = globalThis.FileReader;

afterEach(() => {
  globalThis.FileReader = OriginalFileReader;
});

// ---------------------------------------------------------------------------
// Helpers for resizeImage tests
// ---------------------------------------------------------------------------

/** Build a minimal Image stub whose onload fires synchronously. */
function makeImageStub(naturalWidth: number, naturalHeight: number) {
  return {
    onload: null as (() => void) | null,
    onerror: null as (() => void) | null,
    width: naturalWidth,
    height: naturalHeight,
    set src(_url: string) {
      this.onload?.();
    },
  };
}

/** Build a minimal Image stub whose onerror fires synchronously. */
function makeFailingImageStub() {
  return {
    onload: null as (() => void) | null,
    onerror: null as (() => void) | null,
    width: 0,
    height: 0,
    set src(_url: string) {
      this.onerror?.();
    },
  };
}

describe('createImagePreview', () => {
  it('resolves with a data URL for the file contents', async () => {
    const file = new File(['hello'], 'pixel.png', { type: 'image/png' });

    await expect(createImagePreview(file)).resolves.toBe('data:image/png;base64,aGVsbG8=');
  });

  it('rejects when the FileReader fails', async () => {
    class FailingFileReader {
      onerror: (() => void) | null = null;

      readAsDataURL() {
        this.onerror?.();
      }
    }
    globalThis.FileReader = FailingFileReader as unknown as typeof FileReader;

    const file = new File(['hello'], 'pixel.png', { type: 'image/png' });

    await expect(createImagePreview(file)).rejects.toThrow('Failed to read file');
  });
});

describe('resizeImage', () => {
  let revokeObjectURL: jest.Mock;
  let createObjectURL: jest.Mock;

  beforeEach(() => {
    revokeObjectURL = jest.fn();
    createObjectURL = jest.fn().mockReturnValue('blob:mock-url');
    globalThis.URL.revokeObjectURL = revokeObjectURL;
    globalThis.URL.createObjectURL = createObjectURL;
  });

  it('scales proportionally when only the width exceeds its max', async () => {
    // 800×200 image, maxWidth=400 maxHeight=400 → width halved, height halved
    const imgStub = makeImageStub(800, 200);

    jest.spyOn(globalThis, 'Image' as never).mockImplementation(
      () => imgStub as unknown as HTMLImageElement,
    );

    const mockBlob = new Blob(['data'], { type: 'image/jpeg' });
    const canvasStub = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: jest.fn() }),
      toBlob: (cb: (b: Blob | null) => void) => cb(mockBlob),
    };
    jest.spyOn(document, 'createElement').mockReturnValue(
      canvasStub as unknown as HTMLCanvasElement,
    );

    const file = new File(['data'], 'avatar.png', { type: 'image/png' });
    const result = await resizeImage(file, { maxWidth: 400, maxHeight: 400 });

    expect(result).toBeInstanceOf(File);
    expect(canvasStub.width).toBe(400);
    expect(canvasStub.height).toBe(100);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');

    jest.restoreAllMocks();
  });

  it('calls URL.revokeObjectURL on the error path and rejects', async () => {
    const imgStub = makeFailingImageStub();

    jest.spyOn(globalThis, 'Image' as never).mockImplementation(
      () => imgStub as unknown as HTMLImageElement,
    );

    const canvasStub = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: jest.fn() }),
      toBlob: jest.fn(),
    };
    jest.spyOn(document, 'createElement').mockReturnValue(
      canvasStub as unknown as HTMLCanvasElement,
    );

    const file = new File(['data'], 'avatar.png', { type: 'image/png' });

    await expect(resizeImage(file)).rejects.toThrow('Failed to load image');
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');

    jest.restoreAllMocks();
  });

  it('rejects immediately when canvas.getContext("2d") returns null', async () => {
    const imgStub = makeImageStub(100, 100);

    jest.spyOn(globalThis, 'Image' as never).mockImplementation(
      () => imgStub as unknown as HTMLImageElement,
    );

    const canvasStub = {
      width: 0,
      height: 0,
      getContext: () => null,
      toBlob: jest.fn(),
    };
    jest.spyOn(document, 'createElement').mockReturnValue(
      canvasStub as unknown as HTMLCanvasElement,
    );

    const file = new File(['data'], 'avatar.png', { type: 'image/png' });

    await expect(resizeImage(file)).rejects.toThrow('Failed to get canvas context');

    jest.restoreAllMocks();
  });
});
