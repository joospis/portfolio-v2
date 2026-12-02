import './Title.css';

/**
 * The opening: "Portfolio" in the sky, then a fade to white above the
 * clouds, then a stretch of pure white holding the subtitle. The fade and the
 * white are opaque layers over the clouds, so no cloud shading shows through
 * them.
 */
export default function Title() {
  return (
    <div class="title">
      <div class="title__hero">
        <h1>Portfolio</h1>
      </div>
      <div class="title__fade" />
      <div class="title__white">
        <div class="subtitle">...if my mind was a house...</div>
      </div>
    </div>
  );
}
