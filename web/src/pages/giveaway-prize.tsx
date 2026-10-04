import React, { useEffect } from 'react';
import { Box, Button, CloseButton, FileButton, Group, Image, Paper, Stack, Text, TextInput } from '@mantine/core';
import { LuImagePlus } from 'react-icons/lu';
import { notify } from '../ui';

// What a giveaway is for: a short prize text and an optional screenshot of it.

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** A screenshot on screen: the server's URL, or a local preview of a file not uploaded yet. */
export type PrizeImage = { url: string; file?: File };

/** Error message for a file the server would refuse, or undefined when it is fine. */
export function imageProblem(file: File) {
  if (!IMAGE_TYPES.includes(file.type)) return 'The screenshot must be a PNG, JPEG, WebP or GIF image.';
  if (file.size > MAX_IMAGE_BYTES) return 'The screenshot must be 5 MB or smaller.';
  return undefined;
}

/** Calls `onImage` for an image pasted anywhere on the page (Ctrl+V of a screenshot). */
export function usePastedImage(onImage: (file: File) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
      if (!file) return; // Plain text pastes (e.g. into the names list) are left alone.
      event.preventDefault();
      onImage(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onImage, enabled]);
}

type Props = {
  prize: string;
  onPrizeChange: (prize: string) => void;
  image?: PrizeImage;
  onPickImage: (file: File) => void;
  onRemoveImage: () => void;
  /** Saved wheels save on demand; unsaved wheels keep the prize until the wheel itself is saved. */
  saved: boolean;
  prizeDirty: boolean;
  onSavePrize: () => void;
  savingPrize: boolean;
  uploading: boolean;
};

export function PrizeEditor({ prize, onPrizeChange, image, onPickImage, onRemoveImage, saved, prizeDirty, onSavePrize, savingPrize, uploading }: Props) {
  const pick = (file: File | null) => {
    if (!file) return;
    const problem = imageProblem(file);
    if (problem) notify.error(problem);
    else onPickImage(file);
  };
  return (
    <Paper p="md" radius="md" mb="xs" component="section" aria-label="Giveaway prize">
      <Group align="flex-start" gap="md" wrap="wrap">
        <Stack gap="xs" flex="1 1 280px" maw={520}>
          <Group align="flex-end" gap="sm" wrap="nowrap">
            <TextInput
              flex={1}
              label="What's the prize?"
              placeholder="e.g. $50M, AK-47, a car…"
              value={prize}
              maxLength={200}
              onChange={e => onPrizeChange(e.currentTarget.value)}
              onKeyDown={e => { if (e.key === 'Enter' && saved && prizeDirty) onSavePrize(); }}
            />
            {saved && <Button variant="default" onClick={onSavePrize} disabled={!prizeDirty} loading={savingPrize}>Save prize</Button>}
          </Group>
          <Group gap="sm">
            <FileButton onChange={pick} accept={IMAGE_TYPES.join(',')}>
              {props => <Button {...props} variant="default" size="xs" leftSection={<LuImagePlus />} loading={uploading}>
                {image ? 'Replace screenshot' : 'Add screenshot'}
              </Button>}
            </FileButton>
            <Text size="xs" c="dimmed">Optional. PNG, JPEG, WebP or GIF up to 5 MB, or paste one with Ctrl+V.</Text>
          </Group>
          {!saved && (prize || image) && (
            <Text size="xs" c="dimmed">Saved with the wheel when you share it or draw a winner.</Text>
          )}
        </Stack>
        {image && (
          <Box pos="relative">
            <Image src={image.url} alt={prize ? `Screenshot of the prize: ${prize}` : 'Screenshot of the prize'} radius="md" h={120} w="auto" maw={260} fit="contain" />
            <CloseButton pos="absolute" top={4} right={4} size="sm" variant="filled" aria-label="Remove screenshot" onClick={onRemoveImage} disabled={uploading} />
          </Box>
        )}
      </Group>
    </Paper>
  );
}
