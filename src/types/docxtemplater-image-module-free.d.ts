// Minimal type declaration for the MIT community image module (no bundled types).
// Wired into fillContractTemplate to insert {%kat_plani} floor-plan images.
declare module "docxtemplater-image-module-free" {
  type ImageData = Buffer | Uint8Array | ArrayBuffer;
  interface ImageModuleOptions {
    centered?: boolean;
    getImage: (tagValue: string, tagName: string) => ImageData;
    getSize: (img: ImageData, tagValue: string, tagName: string) => [number, number];
    fileType?: string;
  }
  export default class ImageModule {
    constructor(options: ImageModuleOptions);
  }
}
