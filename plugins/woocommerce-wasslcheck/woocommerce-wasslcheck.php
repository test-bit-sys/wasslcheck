<?php
/**
 * Plugin Name: WasslCheck BaridiMob Auto-Verify Gateway for WooCommerce
 * Plugin URI:  https://github.com/wasslcheck/wasslcheck
 * Description: Self-hosted BaridiMob checkout for WooCommerce with unique-amount matching, automated PDF forensic verification, Layer-2 Algérie Poste notification matching, and HMAC-SHA256 webhooks. Zero gateway commissions; payments go directly to your RIP.
 * Version:     0.1.0
 * Author:      WasslCheck Contributors (Algeria Open Source)
 * License:     MIT
 * Requires PHP: 8.0
 * WC requires at least: 7.0
 */

if (!defined('ABSPATH')) {
    exit;
}

add_action('plugins_loaded', function () {
    if (!class_exists('WC_Payment_Gateway')) {
        return;
    }

    class WC_Gateway_WasslCheck_BaridiMob extends WC_Payment_Gateway {
        public string $server_url = '';
        public string $admin_api_key = '';
        public string $webhook_secret = '';
        public string $use_unique_amount = 'yes';
        public string $require_bank_signal = 'yes';
        public int $auto_approve_max_dzd = 1500;

        public function __construct() {
            $this->id                 = 'wasslcheck_baridimob';
            $this->method_title       = 'BaridiMob — التحقق الآلي (WasslCheck)';
            $this->method_description = 'استقبل تحويلات BaridiMob مباشرة على رقم RIP الخاص بك مع تحقق جنائي آلي من الوصل وتأكيد فوري عبر Webhook.';
            $this->has_fields         = false;
            $this->supports           = ['products'];

            $this->init_form_fields();
            $this->init_settings();

            $this->title                = (string) $this->get_option('title', 'الدفع عبر BaridiMob (تحقق آلي فوري)');
            $this->description          = (string) $this->get_option('description', 'حوّل المبلغ الدقيق إلى حسابنا البريدي وارفع وصل PDF من BaridiMob لتأكيد طلبك تلقائياً.');
            $this->server_url           = rtrim((string) $this->get_option('server_url', 'http://127.0.0.1:4242'), '/');
            $this->admin_api_key        = (string) $this->get_option('admin_api_key', '');
            $this->webhook_secret       = (string) $this->get_option('webhook_secret', '');
            $this->use_unique_amount    = (string) $this->get_option('use_unique_amount', 'yes');
            $this->require_bank_signal  = (string) $this->get_option('require_bank_signal', 'yes');
            $this->auto_approve_max_dzd = (int) $this->get_option('auto_approve_max_dzd', 1500);

            add_action('woocommerce_update_options_payment_gateways_' . $this->id, [$this, 'process_admin_options']);
            add_action('woocommerce_thankyou_' . $this->id, [$this, 'render_checkout_widget']);
        }

        public function init_form_fields(): void {
            $webhook_endpoint = rest_url('wasslcheck/v1/webhook');
            $this->form_fields = [
                'enabled' => [
                    'title'   => 'تفعيل / Enable',
                    'type'    => 'checkbox',
                    'label'   => 'تفعيل الدفع والتحقق الآلي عبر BaridiMob (WasslCheck)',
                    'default' => 'yes',
                ],
                'title' => [
                    'title'   => 'اسم وسيلة الدفع',
                    'type'    => 'text',
                    'default' => 'الدفع عبر BaridiMob (تحقق آلي)',
                ],
                'description' => [
                    'title'   => 'الوصف للزبون',
                    'type'    => 'textarea',
                    'default' => 'حوّل المبلغ الدقيق عبر BaridiMob وارفع ملف وصل PDF الأصلي للتحقق التلقائي.',
                ],
                'server_url' => [
                    'title'       => 'رابط خادم WasslCheck الذاتي',
                    'type'        => 'text',
                    'description' => 'مثال: https://pay.mystore.dz — يجب أن يكون HTTPS في بيئة الإنتاج.',
                    'default'     => 'http://127.0.0.1:4242',
                ],
                'admin_api_key' => [
                    'title'       => 'مفتاح الإدارة (X-WasslCheck-Admin-Key)',
                    'type'        => 'password',
                    'description' => 'يطابق متغير البيئة WASSLCHECK_ADMIN_KEY على خادمك.',
                ],
                'webhook_secret' => [
                    'title'       => 'مفتاح توقيع Webhook (HMAC-SHA256)',
                    'type'        => 'password',
                    'description' => 'يطابق WASSLCHECK_WEBHOOK_SECRET. رابط الاستقبال التلقائي: ' . esc_html($webhook_endpoint),
                ],
                'use_unique_amount' => [
                    'title'   => 'تفعيل المبلغ الفريد (+1 إلى +99 دج)',
                    'type'    => 'checkbox',
                    'label'   => 'تمييز كل طلبية بمبلغ فريد للمطابقة الآلية 100% مع إشعارات بريد الجزائر',
                    'default' => 'yes',
                ],
                'require_bank_signal' => [
                    'title'   => 'التأكيد المزدوج (PDF + إشعار بريد الجزائر)',
                    'type'    => 'checkbox',
                    'label'   => 'يُوصى بتفعيله: لا يؤكد الطلبية حتى يصل إشعار الاستلام الحقيقي أو موافقتك اليدوية',
                    'default' => 'yes',
                ],
                'auto_approve_max_dzd' => [
                    'title'       => 'سقف التفعيل الآلي بدون إشعار بنكي (دج)',
                    'type'        => 'number',
                    'default'     => '1500',
                    'description' => 'يُطبّق فقط عند تعطيل خيار التأكيد المزدوج أعلاه للطلبات الصغيرة.',
                ],
            ];
        }

        public function process_payment($order_id): array {
            $order = wc_get_order($order_id);
            if (!$order) {
                wc_add_notice('تعذّر العثور على الطلبية.', 'error');
                return ['result' => 'failure'];
            }

            $payload = [
                'orderId'           => 'WC-' . $order->get_id(),
                'baseAmountDzd'     => (float) $order->get_total(),
                'description'       => sprintf('طلبية #%d — %s', $order->get_id(), get_bloginfo('name')),
                'customerEmail'     => $order->get_billing_email(),
                'useUniqueAmount'   => $this->use_unique_amount === 'yes',
                'requireBankSignal' => $this->require_bank_signal === 'yes',
                'autoApproveMaxDzd' => $this->auto_approve_max_dzd,
                'webhookUrl'        => rest_url('wasslcheck/v1/webhook'),
            ];

            $response = wp_remote_post($this->server_url . '/api/v1/sessions', [
                'timeout' => 15,
                'headers' => [
                    'Content-Type'            => 'application/json',
                    'X-WasslCheck-Admin-Key'  => $this->admin_api_key,
                ],
                'body' => wp_json_encode($payload),
            ]);

            if (is_wp_error($response) || wp_remote_retrieve_response_code($response) >= 300) {
                wc_add_notice('تعذّر إنشاء جلسة الدفع عبر BaridiMob. حاول مجدداً.', 'error');
                return ['result' => 'failure'];
            }

            $data = json_decode((string) wp_remote_retrieve_body($response), true);
            $session = $data['session'] ?? null;
            if (!$session || empty($session['id'])) {
                wc_add_notice('استجابة غير صالحة من خادم WasslCheck.', 'error');
                return ['result' => 'failure'];
            }

            $order->update_meta_data('_wasslcheck_session_id', sanitize_text_field($session['id']));
            $order->update_meta_data('_wasslcheck_payable_dzd', (string) $session['payableAmountDzd']);
            $order->update_status('on-hold', sprintf(
                'بانتظار تحويل BaridiMob بمبلغ %s DZD (جلسة WasslCheck: %s).',
                $session['payableAmountDzd'],
                $session['id']
            ));
            $order->save();

            WC()->cart?->empty_cart();

            return [
                'result'   => 'success',
                'redirect' => $this->get_return_url($order),
            ];
        }

        public function render_checkout_widget(int $order_id): void {
            $order = wc_get_order($order_id);
            if (!$order || $order->is_paid()) {
                return;
            }
            $session_id = (string) $order->get_meta('_wasslcheck_session_id');
            if (!$session_id) {
                return;
            }

            $widget_src = esc_url($this->server_url . '/wasslcheck-checkout.js');
            $api_base   = esc_js($this->server_url);
            $sess_js    = esc_js($session_id);
            ?>
            <div style="margin:24px 0;padding:20px;background:#F7F7F5;border:1px solid #E6E6E2;border-radius:12px;text-align:center;">
                <h3 style="margin-top:0;">إتمام الدفع عبر BaridiMob (تحقق آلي)</h3>
                <p>اضغط على الزر أدناه لعرض رقم RIP والمبلغ الدقيق ورفع وصل التحويل PDF.</p>
                <button type="button" id="wasslcheck-open-btn" style="background:#0B5D47;color:#fff;border:none;padding:12px 22px;border-radius:8px;font-weight:600;cursor:pointer;">
                    فتح نافذة الدفع ورفع الوصل
                </button>
            </div>
            <script src="<?php echo $widget_src; ?>"></script>
            <script>
              (function () {
                function openModal() {
                  if (!window.WasslCheckCheckout) return;
                  window.WasslCheckCheckout.open({
                    apiBase: '<?php echo $api_base; ?>',
                    sessionId: '<?php echo $sess_js; ?>',
                    locale: 'ar',
                    onConfirmed: function () { window.location.reload(); }
                  });
                }
                document.getElementById('wasslcheck-open-btn')?.addEventListener('click', openModal);
                window.addEventListener('load', openModal);
              })();
            </script>
            <?php
        }
    }

    add_filter('woocommerce_payment_gateways', function (array $gateways): array {
        $gateways[] = 'WC_Gateway_WasslCheck_BaridiMob';
        return $gateways;
    });
});

/**
 * Signed HMAC-SHA256 Webhook Receiver: POST /wp-json/wasslcheck/v1/webhook
 */
add_action('rest_api_init', function () {
    register_rest_route('wasslcheck/v1', '/webhook', [
        'methods'             => 'POST',
        'permission_callback' => '__return_true',
        'callback'            => function (WP_REST_Request $request) {
            $settings = get_option('woocommerce_wasslcheck_baridimob_settings', []);
            $secret   = (string) ($settings['webhook_secret'] ?? '');
            if ($secret === '') {
                return new WP_REST_Response(['error' => 'Webhook secret not configured'], 500);
            }

            $raw_body = $request->get_body();
            $sig_hdr  = (string) $request->get_header('x-wasslcheck-signature');

            // Parse t=<ts>,v1=<hex>
            $parts = [];
            foreach (explode(',', $sig_hdr) as $chunk) {
                $kv = explode('=', trim($chunk), 2);
                if (count($kv) === 2) {
                    $parts[$kv[0]] = $kv[1];
                }
            }
            $ts = isset($parts['t']) ? (int) $parts['t'] : 0;
            $v1 = $parts['v1'] ?? '';

            if ($ts <= 0 || $v1 === '' || abs(time() - $ts) > 300) {
                return new WP_REST_Response(['error' => 'Invalid or expired webhook signature timestamp'], 401);
            }

            $expected = hash_hmac('sha256', $ts . '.' . $raw_body, $secret);
            if (!hash_equals($expected, $v1)) {
                return new WP_REST_Response(['error' => 'Invalid HMAC signature'], 401);
            }

            $event   = json_decode($raw_body, true);
            $type    = $event['type'] ?? '';
            $session = $event['session'] ?? null;
            if (!$session || empty($session['orderId'])) {
                return new WP_REST_Response(['error' => 'Missing session payload'], 400);
            }

            $order_id = (int) preg_replace('/^WC-/', '', (string) $session['orderId']);
            $order    = wc_get_order($order_id);
            if (!$order) {
                return new WP_REST_Response(['error' => 'Order not found'], 404);
            }

            if ($type === 'payment.confirmed' && !$order->is_paid()) {
                $tx_id = sanitize_text_field((string) ($session['receiptSummary']['transactionId'] ?? $session['id']));
                $order->payment_complete($tx_id);
                $order->add_order_note(sprintf(
                    'WasslCheck: تم تأكيد دفع BaridiMob تلقائياً (الطريقة: %s | المبلغ: %s DZD | المرجع: %s).',
                    sanitize_text_field((string) $session['confirmationMethod']),
                    sanitize_text_field((string) $session['payableAmountDzd']),
                    $tx_id
                ));
            } elseif ($type === 'payment.receipt_verified') {
                $order->add_order_note(sprintf(
                    'WasslCheck: وصل BaridiMob سليم جنائياً (درجة الثقة %d/100) — بانتظار إشعار الاستلام البنكي.',
                    (int) ($session['receiptSummary']['trustScore'] ?? 0)
                ));
            } elseif ($type === 'payment.receipt_rejected') {
                $order->add_order_note('WasslCheck: تم رفض وصل مشبوه أو مزوّر تلقائياً — ' . sanitize_text_field((string) ($session['rejectionReasonAr'] ?? '')));
            }

            return new WP_REST_Response(['received' => true], 200);
        },
    ]);
});
