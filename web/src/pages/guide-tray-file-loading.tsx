import { List, Text } from '@mantine/core';
import { Code, GuideLink, InfoPage, Section } from './about';

export function GuideTrayFileLoadingPage() {
  return <InfoPage title="Tray App File Loading and Settings" subtitle="How the tray finds and reads console.log.">
    <Section title="Tray menu">
      <List size="sm" spacing="xs">
        <List.Item><b>Re-read log</b> forces a re-parse of the whole console.log.</List.Item>
        <List.Item><b>Open log folder</b> opens the folder holding console.log.</List.Item>
      </List>
    </Section>
    <Section title="Log path">
      <Text size="sm">Auto-detect checks the running gmod.exe folder first, then your Steam libraries (<code>steamapps\common\GarrysMod\garrysmod\console.log</code>). It needs GMod running and <GuideLink to="/guide/console-log">-condebug</GuideLink> set.</Text>
    </Section>
    <Section title="Set it manually">
      <Text size="sm" mb="xs">Add <code>log_path</code> to the tray's <code>config.json</code> (next to the exe). It can be the console.log file, the garrysmod folder or the GarrysMod folder. A wrong path falls back to auto-detect.</Text>
      <Code>{'{ "log_path": "D:\\\\Games\\\\Steam\\\\steamapps\\\\common\\\\GarrysMod\\\\garrysmod\\\\console.log" }'}</Code>
      <Text size="sm" mt="xs">Still stuck? Try the <GuideLink to="/guide/browser-picker">browser file picker</GuideLink>.</Text>
    </Section>
  </InfoPage>;
}
