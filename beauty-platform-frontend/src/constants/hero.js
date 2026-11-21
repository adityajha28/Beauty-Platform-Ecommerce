export const DEFAULT_HERO_IMAGE = `${process.env.PUBLIC_URL || ''}/images/oraya-hero-portrait.jpeg`;

// Replace only the original starter photography; uploaded CMS slides still work.
const STARTER_PHOTOS = ['photo-1560066984-138dadb4c035', 'photo-1522337660859-02fbefca4702', 'photo-1616683693504-3ea7e9ad6fec'];
export function heroImagesFromSlides(slides = []) {
  const images = slides.filter((slide) => slide.isActive !== false && slide.image &&
    !STARTER_PHOTOS.some((photo) => slide.image.includes(photo)))
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)).map((slide) => slide.image);
  return images.length ? [...new Set(images)] : [DEFAULT_HERO_IMAGE];
}
