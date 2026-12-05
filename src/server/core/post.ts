import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Split 50 · Can you cut the shape exactly in half?',
  });
};
