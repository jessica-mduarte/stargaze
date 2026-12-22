// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { Router } from 'wouter-preact';
import { afterEach, expect, test, vi } from 'vitest';
import { GateNotice } from './gate-notice';

afterEach(cleanup);

const renderNotice = (onContinue = vi.fn(), onClose = vi.fn()) => {
  render(
    <Router>
      <GateNotice
        gate="implement"
        missing={['The plan is not approved yet']}
        fix={{ label: 'Open the plan', href: '/changes/add-login/docs/proposal.md' }}
        onContinue={onContinue}
        onClose={onClose}
      />
    </Router>,
  );
  return { onContinue, onClose };
};

test('the notice lists what is missing, with a fix link and Continue anyway', () => {
  renderNotice();
  const notice = screen.getByRole('region', { name: 'Implement waits for an approved plan' });
  expect(notice.textContent).toContain('The plan is not approved yet');
  expect(screen.getByRole('link', { name: 'Open the plan' }).getAttribute('href')).toBe(
    '/changes/add-login/docs/proposal.md',
  );
  expect(screen.getByRole('button', { name: 'Continue anyway' })).toBeTruthy();
});

test('spec scenario: Continue anyway calls back with the reason', () => {
  const { onContinue, onClose } = renderNotice();
  fireEvent.input(screen.getByLabelText('Reason (optional)'), {
    target: { value: '  small fix, reviewed in the PR ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue anyway' }));
  expect(onContinue).toHaveBeenCalledExactlyOnceWith('small fix, reviewed in the PR');
  expect(onClose).not.toHaveBeenCalled();
});

test('an empty reason is undefined', () => {
  const { onContinue } = renderNotice();
  fireEvent.click(screen.getByRole('button', { name: 'Continue anyway' }));
  expect(onContinue).toHaveBeenCalledExactlyOnceWith(undefined);
});

test('spec scenario: closing the notice sends nothing', () => {
  const { onContinue, onClose } = renderNotice();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(onContinue).not.toHaveBeenCalled();
});
