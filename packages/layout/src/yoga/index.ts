import { Config, loadFlex, loadText } from '@react-pdf/blood-core';

const config = new Config();

config.setPointScaleFactor(0);

/**
 * Loads the flexbox engine, which keeps Yoga's node API and its results, and
 * the core that texts are laid out and written with.
 */
export const loadYoga = async () => {
  const [{ Node }] = await Promise.all([loadFlex(), loadText()]);

  const node = { create: () => new Node(config) };

  return { node };
};
