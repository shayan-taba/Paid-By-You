import { describe, expect, it } from "vitest";
import { isAllowedPhotoUrl } from "./photo-hosts";
import { cleanPhotoUrl } from "./data/parliament-nz";

const base = "https://www.parliament.nz/en/mps-and-electorates/members-of-parliament/";

describe("MP photo URLs", () => {
  it("keeps real photos with their crop and version", () => {
    const url = cleanPhotoUrl("/media/10607/abel-steve.jpg?width=200&v=1", base);
    expect(url).toBe("https://www.parliament.nz/media/10607/abel-steve.jpg?width=200&v=1");
    expect(isAllowedPhotoUrl(url)).toBe(true);
  });

  it("treats the lazy-load placeholder as no photo", () => {
    expect(
      cleanPhotoUrl("/legacy-content/images/placeholder/lazyload/square.png", base),
    ).toBeNull();
    expect(cleanPhotoUrl(null, base)).toBeNull();
  });

  it("only allows parliament.nz photos", () => {
    expect(
      isAllowedPhotoUrl(
        "https://www.parliament.nz/legacy-content/images/placeholder/lazyload/square.png",
      ),
    ).toBe(false);
    expect(isAllowedPhotoUrl("https://example.com/media/x.jpg")).toBe(false);
    expect(isAllowedPhotoUrl("not a url")).toBe(false);
    expect(isAllowedPhotoUrl("https://parliament.nz/media/1/x.jpg")).toBe(true);
  });
});
