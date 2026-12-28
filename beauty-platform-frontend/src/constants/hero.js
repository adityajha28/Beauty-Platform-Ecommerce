const assets = process.env.PUBLIC_URL || '';
export const DEFAULT_HERO_IMAGE = assets + '/images/oraya-hero-portrait.jpeg';
export const HOME_PHOTOS = [DEFAULT_HERO_IMAGE, assets + '/images/oraya-makeup.jpg'];

export function heroImagesFromSlides(slides = []) {
  const photos = slides.filter(slide => slide.isActive !== false && slide.image)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map(slide => slide.image);
  const unique = [...new Set(photos)];
  if (!unique.length) return HOME_PHOTOS;
  if (unique.length === 1) unique.push(HOME_PHOTOS.find(photo => photo !== unique[0]));
  return unique;
}
