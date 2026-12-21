import fs from "fs";
import os from "os";
import path from "path";
import { fileFilter, ALLOWED_MIME_TYPES } from "../config/upload";
import { validateFileMimeType } from "../utils/fileValidation";

const LEGACY_ZIP = "application/x-zip-compressed";

const ZIP_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0, 0, 0, 0]);
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF_BYTES = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]);

let tmpDir: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "upload-mime-alias-"));
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeFixture(name: string, bytes: Buffer): string {
  const filePath = path.join(tmpDir, name);
  fs.writeFileSync(filePath, bytes);
  return filePath;
}

function runFileFilter(mimetype: string) {
  const file = { fieldname: "file", originalname: "upload.zip", mimetype } as Express.Multer.File;
  const cb = jest.fn();
  fileFilter({} as Express.Request, file, cb);
  return { file, cb };
}

describe("fileFilter — ZIP MIME alias", () => {
  it("accepts application/x-zip-compressed", () => {
    const { cb } = runFileFilter(LEGACY_ZIP);
    expect(cb).toHaveBeenCalledWith(null, true);
  });

  it("stores the canonical application/zip type for an aliased upload", () => {
    const { file } = runFileFilter(LEGACY_ZIP);
    expect(file.mimetype).toBe("application/zip");
  });

  it("leaves a canonical application/zip upload unchanged", () => {
    const { file, cb } = runFileFilter("application/zip");
    expect(cb).toHaveBeenCalledWith(null, true);
    expect(file.mimetype).toBe("application/zip");
  });

  it("does not accept application/octet-stream as a blanket rule", () => {
    const { cb } = runFileFilter("application/octet-stream");
    expect(cb.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it("still rejects unrelated types", () => {
    const { cb } = runFileFilter("text/plain");
    expect(cb.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it("keeps existing allowed types accepted and unchanged", () => {
    for (const mimetype of ["application/pdf", "image/jpeg", "image/png", "video/mp4"]) {
      const { file, cb } = runFileFilter(mimetype);
      expect(cb).toHaveBeenCalledWith(null, true);
      expect(file.mimetype).toBe(mimetype);
    }
  });

  it("keeps the allowed list itself unchanged (no alias added)", () => {
    expect(ALLOWED_MIME_TYPES).toEqual([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "video/mp4",
      "application/zip",
    ]);
  });
});

describe("validateFileMimeType — ZIP MIME alias", () => {
  it("does not reject a real ZIP sent with the legacy alias", async () => {
    const filePath = writeFixture("alias.zip", ZIP_BYTES);
    const result = await validateFileMimeType(filePath, LEGACY_ZIP);
    expect(result.valid).toBe(true);
    expect(result.detectedType).toBe("application/zip");
  });

  it("still accepts a real ZIP sent with the canonical type", async () => {
    const filePath = writeFixture("canonical.zip", ZIP_BYTES);
    const result = await validateFileMimeType(filePath, "application/zip");
    expect(result.valid).toBe(true);
  });

  it("rejects a non-ZIP file (PNG) that is labelled with the ZIP alias", async () => {
    const filePath = writeFixture("fake.zip", PNG_BYTES);
    const result = await validateFileMimeType(filePath, LEGACY_ZIP);
    expect(result.valid).toBe(false);
    expect(result.error).toBe("Declared MIME type does not match actual file content");
  });

  it("rejects a ZIP file declared as application/octet-stream", async () => {
    const filePath = writeFixture("octet.zip", ZIP_BYTES);
    const result = await validateFileMimeType(filePath, "application/octet-stream");
    expect(result.valid).toBe(false);
  });

  it("keeps existing types validated as before", async () => {
    const filePath = writeFixture("doc.pdf", PDF_BYTES);
    const ok = await validateFileMimeType(filePath, "application/pdf");
    expect(ok.valid).toBe(true);
    expect(ok.detectedType).toBe("application/pdf");

    const mismatch = await validateFileMimeType(filePath, "image/png");
    expect(mismatch.valid).toBe(false);
  });
});
