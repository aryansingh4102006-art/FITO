import { formatHeight, type DatabaseStatus } from '@fito/shared';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  LogIn,
  LogOut,
  Mail,
  PencilLine,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Target,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PendingDeletionNotice } from '@/features/account-deletion';
import { LegalDocumentList } from '@/features/legal';
import { GOALS, labelOf } from '@/features/onboarding';
import { PrivacyPermissions } from '../components/PrivacyPermissions';
import { meStore, useMe } from '@/lib/account/me';
import { useApiHealth, type ApiHealthState } from '@/lib/api/useApiHealth';
import { formatInteger } from '@/lib/format';
import { session } from '@/lib/auth/session';
import { useSession } from '@/lib/auth/useSession';
import { colors, radius, space, type ColorToken } from '@/theme';
import {
  Badge,
  Button,
  Card,
  Icon,
  ListItem,
  Screen,
  ScreenHeader,
  SectionHeader,
  Text,
  type IconComponent,
} from '@/ui';

export function ProfileScreen() {
  const { state, recheck } = useApiHealth();
  const appVersion = Constants.expoConfig?.version ?? 'unknown';

  return (
    <Screen testID="profile-screen">
      <ScreenHeader eyebrow="Account" title="Profile" />

      <PendingDeletionSection />
      <AccountSection />
      <PlanSection />

      <SectionHeader title="App" />
      <Card padding={space[4]}>
        <ListItem
          title="FITO"
          subtitle={__DEV__ ? 'Development build' : 'Release build'}
          trailing={`v${appVersion}`}
          leading={<Leading icon={Smartphone} />}
        />
        <View style={styles.divider} />
        <ServerStatusRow state={state} />
        {state.status === 'offline' ? (
          <View style={styles.retry}>
            <Button
              label="Check again"
              variant="secondary"
              leftIcon={RefreshCw}
              onPress={recheck}
              testID="recheck-server"
            />
          </View>
        ) : null}
      </Card>

      <SectionHeader title="Privacy" />
      <Card>
        <View style={styles.privacy}>
          <Leading icon={ShieldCheck} />
          <View style={styles.privacyText}>
            <Text variant="heading.sm">Your health data stays yours</Text>
            <Text variant="body.md" color="textSecondary">
              Body photos and health data are never sold or used for advertising. AI features ask
              for your explicit consent first, and you can withdraw it here at any time.
            </Text>
          </View>
        </View>
      </Card>
      <PrivacyPermissions />
      <SectionHeader title="Policies" />
      <LegalDocumentList />
      <DeleteAccountSection />
    </Screen>
  );
}

/** Signing in must not hide a deletion this phone requested that is not finished. */
function PendingDeletionSection() {
  const state = useSession();
  return state.status === 'signedIn' ? <PendingDeletionNotice /> : null;
}

function AccountSection() {
  const state = useSession();
  const [signingOut, setSigningOut] = useState(false);

  if (state.status === 'preview') {
    return (
      <>
        <SectionHeader title="Account" />
        <Card>
          <View style={styles.account}>
            <Text variant="body.md" color="textSecondary">
              You are exploring FITO with preview data. Nothing is saved to an account.
            </Text>
            <Button
              label="Sign in or create an account"
              leftIcon={LogIn}
              onPress={() => session.exitPreview()}
              testID="preview-sign-in"
            />
          </View>
        </Card>
      </>
    );
  }
  if (state.status !== 'signedIn') return null;
  const { user } = state;

  return (
    <>
      <SectionHeader title="Account" />
      <Card padding={space[4]}>
        <View style={styles.statusRow} testID="account-email">
          <Leading icon={Mail} />
          <View style={styles.statusText}>
            <Text variant="label.md">Email</Text>
            <Text variant="body.sm" color="textSecondary" numberOfLines={1}>
              {user.email}
            </Text>
          </View>
          <Badge
            label={user.emailVerified ? 'Verified' : 'Unverified'}
            tone={user.emailVerified ? 'primary' : 'warning'}
          />
        </View>
        <View style={styles.account}>
          {user.emailVerified ? null : (
            <Button
              label="Verify email"
              variant="secondary"
              onPress={() => router.push('/verify-email')}
              testID="account-verify"
            />
          )}
          <Button
            label="Sign out"
            variant="ghost"
            leftIcon={LogOut}
            loading={signingOut}
            onPress={async () => {
              setSigningOut(true);
              try {
                await session.signOut();
              } finally {
                setSigningOut(false);
              }
            }}
            testID="account-sign-out"
          />
        </View>
      </Card>
    </>
  );
}

/** The way to delete the account, last on the screen and visually apart from everyday actions. */
function DeleteAccountSection() {
  const state = useSession();
  if (state.status !== 'signedIn') return null;
  return (
    <>
      <SectionHeader title="Delete account" />
      <Card>
        <View style={styles.privacy}>
          <View style={styles.warningLeading}>
            <Icon icon={Trash2} size={18} color="warning" />
          </View>
          <View style={styles.privacyText}>
            <Text variant="body.md" color="textSecondary">
              Permanently delete your FITO account and everything linked to it. You will be asked
              for your password first.
            </Text>
            <Button
              label="Delete account"
              variant="secondary"
              onPress={() => router.push('/delete-account')}
              testID="profile-delete-account"
            />
          </View>
        </View>
      </Card>
    </>
  );
}

/** The saved goal and daily targets, with the way to change the answers behind them. */
function PlanSection() {
  const state = useSession();
  const me = useMe();
  const signedIn = state.status === 'signedIn';

  useEffect(() => {
    if (signedIn && me.status === 'idle') void meStore.load();
  }, [signedIn, me.status]);

  if (!signedIn || me.status !== 'ready' || !me.me.profile) return null;
  const { profile, fitness, targets, preferences } = me.me;

  return (
    <>
      <SectionHeader title="Your plan" />
      <Card padding={space[4]}>
        <View style={styles.statusRow} testID="plan-summary">
          <Leading icon={Target} />
          <View style={styles.statusText}>
            <Text variant="label.md">{labelOf(GOALS, fitness?.goal) || 'Goal'}</Text>
            <Text variant="body.sm" color="textSecondary">
              {targets
                ? `${formatInteger(targets.kcal)} kcal · P ${targets.proteinG} g · C ${targets.carbsG} g · F ${targets.fatG} g`
                : 'Targets are being prepared.'}
            </Text>
            <Text variant="body.sm" color="textMuted">
              {`${profile.displayName} · ${profile.ageYears} · ${formatHeight(profile.heightCm, preferences.units)}`}
            </Text>
          </View>
        </View>
        <View style={styles.account}>
          <Button
            label="Update my answers"
            variant="secondary"
            leftIcon={PencilLine}
            onPress={() => router.push('/edit-profile')}
            testID="plan-edit"
          />
        </View>
      </Card>
    </>
  );
}

const DATABASE_LABEL: Record<DatabaseStatus, string> = {
  ok: 'database connected',
  unavailable: 'database unavailable',
  not_configured: 'database not configured',
};

export interface ServerStatusView {
  subtitle: string;
  trailing: string;
  tone: ColorToken;
}

/** What the server row shows. The state is always spelled out in text, never by colour alone. */
export function describeServerStatus(state: ApiHealthState): ServerStatusView {
  if (state.status === 'checking') {
    return { subtitle: 'Checking connection…', trailing: '…', tone: 'textMuted' };
  }
  if (state.status === 'offline') {
    return { subtitle: state.message, trailing: 'Offline', tone: 'warning' };
  }
  const { version, database } = state.health;
  return {
    subtitle: `Connected · API v${version} · ${DATABASE_LABEL[database]}`,
    trailing: database === 'ok' ? 'Online' : 'Limited',
    tone: database === 'ok' ? 'secondary' : 'warning',
  };
}

function ServerStatusRow({ state }: { state: ApiHealthState }) {
  const view = describeServerStatus(state);

  return (
    <View
      style={styles.statusRow}
      testID="server-status"
      accessible
      accessibilityLabel={`FITO server: ${view.trailing}. ${view.subtitle}`}
    >
      <Leading icon={Server} />
      <View style={styles.statusText}>
        <Text variant="label.md">FITO server</Text>
        <Text variant="body.sm" color="textSecondary">
          {view.subtitle}
        </Text>
      </View>
      <View style={styles.statusPill}>
        <View style={[styles.statusDot, { backgroundColor: colors[view.tone] }]} />
        <Text variant="label.sm" color={view.tone}>
          {view.trailing}
        </Text>
      </View>
    </View>
  );
}

function Leading({ icon }: { icon: IconComponent }) {
  return (
    <View style={styles.leading}>
      <Icon icon={icon} size={18} color="primary" />
    </View>
  );
}

const styles = StyleSheet.create({
  leading: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningLeading: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.warningTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: space[2],
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 },
  statusText: { flex: 1, gap: 2 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  statusDot: { width: 8, height: 8, borderRadius: radius.full },
  retry: { marginTop: space[3] },
  account: { gap: space[3], marginTop: space[3] },
  privacy: { flexDirection: 'row', gap: space[4] },
  privacyText: { flex: 1, gap: space[2] },
});
