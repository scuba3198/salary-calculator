import { test, expect } from '@playwright/test';

test.describe('Nepali Salary Calculator E2E', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('Guest User Journey: Calculate Net Salary', async ({ page }) => {
        // Verify the guest banner is visible
        await expect(page.getByText('Guest Mode: Data is unsaved.')).toBeVisible();

        // Verify default stats
        await expect(page.getByText('Net Salary').locator('..').locator('.value')).toContainText('Rs. 0');

        // Fill Settings
        await page.locator('#hourlyRate').fill('500');
        await page.locator('#dailyHours').fill('8');
        await page.locator('#tdsPercentage').fill('10');

        // Click on a calendar day. Let's find one that is enabled.
        // There are `.calendar-day` elements. We ignore `.disabled`.
        // We click the first `.calendar-day:not(.disabled)`.
        const activeDays = page.locator('.calendar-day:not(.disabled)');
        await activeDays.first().click();

        // Clicking one day = 8 hours = 4000 gross. TDS = 10% (400) -> Net = 3600
        await expect(page.getByText('Net Salary').locator('..').locator('.value')).toContainText('Rs. 3,600');

        // Click another day
        await activeDays.nth(1).click();

        // Clicking two days = 16 hours = 8000 gross. TDS = 800 -> Net = 7200
        await expect(page.getByText('Net Salary').locator('..').locator('.value')).toContainText('Rs. 7,200');
    });

    test('Modal Interaction: Login UI appears and closes', async ({ page }) => {
        // The "Login" button should be in the header.
        const loginBtn = page.getByRole('button', { name: 'Login', exact: true });

        await loginBtn.first().click();

        // The "Login" modal should appear. Wait for its container.
        const authContainer = page.locator('.auth-container');
        await expect(authContainer).toBeVisible();

        // Close the modal using the X button
        await page.getByRole('button').filter({ has: page.locator('svg.lucide-x') }).click();

        await expect(authContainer).not.toBeVisible();
    });

    test('PWA Functionality: Manifest is served', async ({ page }) => {
        // Check if the manifest link exists in the DOM
        const manifestLink = page.locator('link[rel="manifest"]');
        await expect(manifestLink).toBeAttached();

        // Wait to make sure Vite served it (or if it's auto-injected by VitePWA)
        const href = await manifestLink.getAttribute('href');
        expect(href).toBeTruthy();

        // Fetch it to ensure it resolves to a valid JSON manifest
        const response = await page.request.get(href!);
        expect(response.ok()).toBeTruthy();

        const manifest = await response.json();
        expect(manifest.name).toBe('Salary Calculator');
        expect(manifest.short_name).toBe('SalaryCalc');
        expect(manifest.theme_color).toBe('#ffffff');
    });
});

test.describe('Install banner on a phone', () => {
    test.use({
        userAgent:
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    });

    test('Install App opens the browser install prompt and hides the banner', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByText('Guest Mode: Data is unsaved.')).toBeVisible();

        await page.evaluate(() => {
            const event = new Event('beforeinstallprompt', { cancelable: true });
            Object.assign(event, {
                prompt: async () => {
                    (window as unknown as { prompted: boolean }).prompted = true;
                },
            });
            window.dispatchEvent(event);
        });

        const installBtn = page.getByRole('button', { name: 'Install App' });
        await expect(installBtn).toBeVisible();
        await installBtn.click();

        expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
        await expect(installBtn).toBeHidden();
    });
});
