import { describe, expect, it } from "vitest";
import { isAllowedPhotoUrl, photoSrc } from "./photo-hosts";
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

  it("undoes &amp; from HTML", () => {
    expect(cleanPhotoUrl("/media/1/x.jpg?width=200&amp;height=200&amp;v=9", base)).toBe(
      "https://www.parliament.nz/media/1/x.jpg?width=200&height=200&v=9",
    );
  });

  it("asks for the size needed, keeping the crop and version", () => {
    const src = photoSrc(
      "https://www.parliament.nz/media/12314/hampton-george.jpg?cc=0.07,0.04,0.07,0.27&amp;width=200&amp;height=200&amp;v=134",
      352,
    );
    const url = new URL(src!);
    expect(url.searchParams.get("cc")).toBe("0.07,0.04,0.07,0.27");
    expect(url.searchParams.get("width")).toBe("352");
    expect(url.searchParams.get("height")).toBe("352");
    expect(url.searchParams.get("v")).toBe("134");
  });

  it("leaves a photo with no size alone, and refuses other hosts", () => {
    expect(photoSrc("https://parliament.nz/media/1/x.jpg", 100)).toBe(
      "https://parliament.nz/media/1/x.jpg",
    );
    expect(photoSrc("https://example.com/media/x.jpg", 100)).toBeNull();
  });
});
