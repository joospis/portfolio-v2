import DriftingClouds from './components/DriftingClouds';
import Room from './components/Room';
import Title from './components/Title';
import './App.css';

export default function App() {
  return (
    <main class="sky">
      <div class="sky__clouds">
        <DriftingClouds />
      </div>

      <Title />

      {/* The first room of the house. */}
      <Room wallpaper="/wallpapers/blue.webp" />
    </main>
  );
}
