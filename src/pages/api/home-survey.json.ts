// The home connectivity survey's questions and ward list, for api/home-survey.php to check answers against.
import hs from '../../data/home-survey.json';
import survey from '../../data/survey.json';
import wards from '../../data/wards.json';

export const GET = () =>
  new Response(JSON.stringify({ steps: hs.steps, wards: [...wards, ...survey.extra_wards], bestTime: survey.single.bestTime }), {
    headers: { 'Content-Type': 'application/json' },
  });
