import * as Notifications from 'expo-notifications';
import { planOf, syncTaskReminders } from '../notifications';
import type { Reminder } from '../reminders';

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(async () => [
    { identifier: 'task:old:x', content: { data: { kind: 'task', planId: 'old', taskId: 'x' } } },
    { identifier: 'other', content: { data: { kind: 'something-else' } } },
  ]),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
}));

const r: Reminder = {
  id: 'task:cp1:wheat-cri-irrigate',
  planId: 'cp1',
  taskId: 'wheat-cri-irrigate',
  due: '2026-12-14',
  fireAt: new Date('2026-12-14T01:30:00.000Z'),
  cropName: 'Wheat',
  task: { id: 'wheat-cri-irrigate', dayOffset: 21, kind: 'irrigate', title: { en: 'First irrigation', hi: 'पहली सिंचाई' }, howTo: { en: 'x', hi: 'x' }, avoidRain: false },
};

it('replaces only task reminders and schedules each at its 07:00 with the plan in its data', async () => {
  await syncTaskReminders([r], (x) => ({ title: `${x.cropName}: First irrigation`, body: 'Due today.' }));
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('task:old:x');
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
    identifier: 'task:cp1:wheat-cri-irrigate',
    content: { title: 'Wheat: First irrigation', body: 'Due today.', data: { kind: 'task', planId: 'cp1', taskId: 'wheat-cri-irrigate' } },
    trigger: { type: 'date', date: r.fireAt, channelId: 'tasks' },
  });
});

it('a tapped task notification gives its plan', () => {
  const resp = (data: unknown) => ({ notification: { request: { content: { data } } } }) as unknown as Notifications.NotificationResponse;
  expect(planOf(resp({ kind: 'task', planId: 'cp1', taskId: 't' }))).toBe('cp1');
  expect(planOf(resp({ kind: 'risk' }))).toBeNull();
  expect(planOf(null)).toBeNull();
});
