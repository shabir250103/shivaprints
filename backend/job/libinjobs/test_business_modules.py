from decimal import Decimal
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import CashAccount, CashTransaction, Delivery, FinanceEntry, FollowUp, InJob, OutJob, PipelineJob, Quotation, Role, StockItem, StockMovement, Supplier, UserProfile, VendorPayment, WastageRecord


class BusinessModuleTests(APITestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_superuser(username='module-admin', password='test-password')
        self.client.force_authenticate(self.admin)
        self.account = CashAccount.objects.create(name='Office cash', account_type='petty', balance=100)
        self.url = reverse('libinjobs:financeentry-list')

    def payload(self, **changes):
        return dict({'entry_type': 'expense', 'amount': '25.50', 'entry_date': '2026-10-18',
                     'account': self.account.pk, 'description': 'Office supplies', 'request_key': str(uuid4())}, **changes)

    def test_credit_debit_and_expense_post_to_cash_once(self):
        for kind, amount in [('credit', '50.00'), ('debit', '10.00'), ('expense', '25.50')]:
            payload = self.payload(entry_type=kind, amount=amount)
            response = self.client.post(self.url, payload, format='json')
            self.assertEqual(response.status_code, 201, response.data)
            duplicate = self.client.post(self.url, payload, format='json')
            self.assertEqual(duplicate.status_code, 200, duplicate.data)
            self.assertEqual(response.data['id'], duplicate.data['id'])
        self.account.refresh_from_db()
        self.assertEqual(self.account.balance, Decimal('114.50'))
        self.assertEqual(CashTransaction.objects.count(), 3)
        self.assertEqual(FinanceEntry.objects.count(), 3)

    def test_failed_entries_leave_no_cash_or_ledger_changes(self):
        for changes in ({'amount': '101'}, {'amount': '0'}, {'entry_type': 'invalid'}):
            response = self.client.post(self.url, self.payload(**changes), format='json')
            self.assertEqual(response.status_code, 400, response.data)
        self.account.refresh_from_db()
        self.assertEqual(self.account.balance, 100)
        self.assertFalse(FinanceEntry.objects.exists())
        self.assertFalse(CashTransaction.objects.exists())

    def test_idempotency_conflict_and_immutable_entries(self):
        payload = self.payload()
        response = self.client.post(self.url, payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        payload['amount'] = '1'
        self.assertEqual(self.client.post(self.url, payload, format='json').status_code, 400)
        url = reverse('libinjobs:financeentry-detail', args=(response.data['id'],))
        self.assertEqual(self.client.patch(url, {'amount': '1'}).status_code, 405)
        self.assertEqual(self.client.delete(url).status_code, 405)

    def test_inactive_account_and_supplier_rejected(self):
        supplier = Supplier.objects.create(name='Inactive', is_active=False)
        self.assertEqual(self.client.post(self.url, self.payload(supplier=supplier.pk), format='json').status_code, 400)
        self.account.is_active = False
        self.account.save()
        self.assertEqual(self.client.post(self.url, self.payload(), format='json').status_code, 400)

    def test_enquiries_preserve_followup_records(self):
        old = FollowUp.objects.create(customer_name='Existing lead', created_by=self.admin)
        url = reverse('libinjobs:enquiry-list')
        self.assertEqual(self.client.get(url).data[0]['id'], old.pk)
        response = self.client.post(url, {'customer_name': 'New lead', 'contact_number': '12345'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(FollowUp.objects.count(), 2)

    def test_enquiry_crud_and_conversion_links(self):
        url = reverse('libinjobs:enquiry-list')
        created = self.client.post(url, {
            'customer_name': 'Enquiry customer', 'contact_number': '9000000000',
            'job_type': 'Business cards', 'quantity': 100, 'quote': 'Double-sided print',
        }, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        enquiry_id = created.data['id']
        detail_url = reverse('libinjobs:enquiry-detail', args=(enquiry_id,))
        edited = self.client.patch(detail_url, {'remarks': 'Call after approval'}, format='json')
        self.assertEqual(edited.status_code, 200, edited.data)
        self.assertEqual(edited.data['remarks'], 'Call after approval')

        pipeline = self.client.post(reverse('libinjobs:pipelinejob-list'), {
            'source_enquiry': enquiry_id, 'client_name': 'Enquiry customer',
            'contact_number': '9000000000', 'job_type': 'Business cards', 'quantity': 100,
        }, format='json')
        self.assertEqual(pipeline.status_code, 201, pipeline.data)
        quotation = self.client.post(reverse('libinjobs:quotation-list'), {
            'source_enquiry': enquiry_id, 'customer_name': 'Enquiry customer',
            'quotation_date': '2026-10-22',
            'items': [{'description': 'Business cards', 'quantity': '100', 'unit_price': '1'}],
        }, format='json')
        self.assertEqual(quotation.status_code, 201, quotation.data)
        related = self.client.get(detail_url)
        self.assertEqual(related.data['converted_pipeline_jobs'][0]['id'], pipeline.data['id'])
        self.assertEqual(related.data['converted_quotations'][0]['id'], quotation.data['id'])

        self.assertEqual(self.client.delete(detail_url).status_code, 204)
        self.assertIsNone(PipelineJob.objects.get(pk=pipeline.data['id']).source_enquiry_id)
        self.assertIsNone(Quotation.objects.get(pk=quotation.data['id']).source_enquiry_id)

    def test_supplier_master_and_out_job_connection(self):
        response = self.client.post(reverse('libinjobs:supplier-list'), {'name': 'Print supplier', 'mobile': None}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        supplier_id = response.data['id']
        job = self.client.post(reverse('libinjobs:outjob-list'), {
            'customer_name': 'Customer', 'job_type': 'Print', 'vendor': 'Old label', 'supplier': supplier_id,
        }, format='json')
        self.assertEqual(job.status_code, 201, job.data)
        self.assertEqual(OutJob.objects.get(pk=job.data['id']).supplier_id, supplier_id)
        self.assertEqual(OutJob.objects.get(pk=job.data['id']).vendor, 'Print supplier')
        options = self.client.get(reverse('libinjobs:outjob-create-options'))
        self.assertEqual(options.data['suppliers'][0]['id'], supplier_id)

    def test_out_job_creation_with_vendor_payment_fields(self):
        job = self.client.post(reverse('libinjobs:outjob-list'), {
            'customer_name': 'Test Customer',
            'job_type': 'Signage Board',
            'vendor': 'Supplier XYZ',
            'quantity': 2,
            'total_amount': '1500.00',
            'advance': '500.00',
            'customer_payment_method': 'UPI',
            'vendor_total_payment': '1000.00',
            'vendor_advance': '300.00',
            'vendor_payment_method': 'Petty Cash',
        }, format='json')
        self.assertEqual(job.status_code, 201, job.data)
        out_job = OutJob.objects.get(pk=job.data['id'])
        self.assertEqual(out_job.vendor, 'Supplier XYZ')
        self.assertEqual(out_job.total_amount, Decimal('1500.00'))
        self.assertEqual(out_job.advance, Decimal('500.00'))
        self.assertEqual(out_job.vendor_total_payment, Decimal('1000.00'))
        self.assertEqual(out_job.vendor_advance, Decimal('300.00'))

        # Also test patch/update
        update = self.client.patch(reverse('libinjobs:outjob-detail', args=(out_job.pk,)), {
            'remarks': 'Updated remarks',
            'vendor_payment_method': 'Petty Cash',
        }, format='json')
        self.assertEqual(update.status_code, 200, update.data)

    def test_permissions_and_finance_lookup_do_not_require_cash_admin(self):
        staff = get_user_model().objects.create_user(username='finance-staff')
        role = Role.objects.create(name='Finance only', default_permissions={'finance': True})
        UserProfile.objects.create(user=staff, role=role)
        self.client.force_authenticate(staff)
        self.assertEqual(self.client.get(reverse('libinjobs:financeentry-accounts')).status_code, 200)
        self.assertEqual(self.client.get(reverse('libinjobs:supplier-list')).status_code, 403)
        self.assertEqual(self.client.get(reverse('libinjobs:enquiry-list')).status_code, 403)
        self.assertEqual(self.client.post(self.url, self.payload(), format='json').status_code, 201)
        role.default_permissions = {}
        role.save()
        self.client.force_authenticate(get_user_model().objects.get(pk=staff.pk))
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_user_creation_with_show_payment_details_toggle(self):
        role = Role.objects.create(name='Operator Role', default_permissions={'injobs': True, 'dashboard': True})
        # Admin creates user with show_payment_details=False
        create_resp = self.client.post(reverse('libinjobs:useraccount-list'), {
            'username': 'operator1',
            'password': 'password123',
            'first_name': 'Press',
            'last_name': 'Operator',
            'role': role.pk,
            'show_payment_details': False,
        }, format='json')
        self.assertEqual(create_resp.status_code, 201, create_resp.data)
        self.assertFalse(create_resp.data['show_payment_details'])

        user = get_user_model().objects.get(username='operator1')
        self.assertFalse(user.libin_profile.show_payment_details)

        # When operator logs in / fetches me, show_payment_details is False
        self.client.force_authenticate(user)
        me_resp = self.client.get(reverse('libinjobs:auth-me'))
        self.assertEqual(me_resp.status_code, 200)
        self.assertFalse(me_resp.data['user']['show_payment_details'])
        self.assertFalse(me_resp.data['permissions']['finance'])

        # In-Job financial fields are masked for this operator
        in_job = InJob.objects.create(
            job_name='Confidential Print',
            customer_name='VIP Client',
            total_amount=Decimal('5000.00'),
            advance=Decimal('2000.00'),
            accepted_by=user,
            created_by=self.admin,
        )
        in_job_resp = self.client.get(reverse('libinjobs:injob-detail', kwargs={'pk': in_job.pk}))
        self.assertEqual(in_job_resp.status_code, 200)
        self.assertIsNone(in_job_resp.data.get('total_amount'))
        self.assertIsNone(in_job_resp.data.get('advance'))
        self.assertIsNone(in_job_resp.data.get('balance'))

        # Dashboard has_finance_access is False
        dash_resp = self.client.get(reverse('libinjobs:dashboard-list'))
        self.assertEqual(dash_resp.status_code, 200)
        self.assertFalse(dash_resp.data['has_finance_access'])

        # Updating user to show_payment_details=True
        self.client.force_authenticate(self.admin)
        update_resp = self.client.patch(
            reverse('libinjobs:useraccount-detail', kwargs={'pk': user.pk}),
            {'show_payment_details': True},
            format='json'
        )
        self.assertEqual(update_resp.status_code, 200)
        self.assertTrue(update_resp.data['show_payment_details'])
        user.libin_profile.refresh_from_db()
        self.assertTrue(user.libin_profile.show_payment_details)

        # In-Job financial fields are now visible to operator
        self.client.force_authenticate(user)
        in_job_resp2 = self.client.get(reverse('libinjobs:injob-detail', kwargs={'pk': in_job.pk}))
        self.assertEqual(in_job_resp2.status_code, 200)
        self.assertEqual(Decimal(str(in_job_resp2.data['total_amount'])), Decimal('5000.00'))
        self.assertEqual(Decimal(str(in_job_resp2.data['advance'])), Decimal('2000.00'))

    def test_in_job_creation_deducts_stock_and_cancel_restores_it(self):
        stock = StockItem.objects.create(name='300gsm', category='Paper', gsm=300, size='14*9', current_stock=Decimal('50.00'))
        resp = self.client.post(reverse('libinjobs:injob-list'), {
            'customer_name': 'Test Client',
            'job_type': 'Visiting Card',
            'gsm': 300,
            'quantity': 20,
            'total_amount': '1000.00',
        }, format='json')
        self.assertEqual(resp.status_code, 201, resp.data)

        stock.refresh_from_db()
        self.assertEqual(stock.current_stock, Decimal('30.00'))

        movement = StockMovement.objects.filter(stock_item=stock, movement_type='out').first()
        self.assertIsNotNone(movement)
        self.assertEqual(movement.quantity, Decimal('20.00'))
        self.assertEqual(movement.balance_after, Decimal('30.00'))

        in_job_id = resp.data['id']
        cancel_resp = self.client.post(reverse('libinjobs:injob-cancel', args=(in_job_id,)))
        self.assertEqual(cancel_resp.status_code, 200)
        stock.refresh_from_db()
        self.assertEqual(stock.current_stock, Decimal('50.00'))

    def test_in_job_wastage_stored_in_wastage_screen_with_machine_generated(self):
        # 1. Create In-Job with wastage_count=5 and is_machine_wastage=True
        resp = self.client.post(reverse('libinjobs:injob-list'), {
            'customer_name': 'Wastage Client',
            'job_type': 'Brochure',
            'quantity': 100,
            'wastage_count': 5,
            'is_machine_wastage': True,
        }, format='json')
        self.assertEqual(resp.status_code, 201, resp.data)
        job_id = resp.data['id']
        job = InJob.objects.get(pk=job_id)
        self.assertTrue(job.is_machine_wastage)
        self.assertEqual(job.wastage_operator_display, 'Machine Generated')

        # 2. Check WastageRecord was automatically created
        wastage = WastageRecord.objects.filter(in_job=job).first()
        self.assertIsNotNone(wastage)
        self.assertEqual(wastage.quantity, Decimal('5.00'))
        self.assertEqual(wastage.wastage_type, WastageRecord.WastageType.MACHINE)
        self.assertIn('Machine Generated', wastage.reason)

        # 3. Check Wastage API list (Wastage screen)
        wastage_list_resp = self.client.get(reverse('libinjobs:wastagerecord-list'))
        self.assertEqual(wastage_list_resp.status_code, 200)
        wastage_data = [w for w in wastage_list_resp.data if w['in_job'] == job_id]
        self.assertEqual(len(wastage_data), 1)
        self.assertEqual(wastage_data[0]['in_job_number'], job.job_number)
        self.assertEqual(wastage_data[0]['wastage_type'], 'machine')

        # 4. Update wastage count on In-Job and assign an employee
        operator = get_user_model().objects.create_user(username='wastage-op', first_name='Ravi', last_name='Kumar')
        patch_resp = self.client.patch(reverse('libinjobs:injob-detail', args=(job_id,)), {
            'wastage_count': 12,
            'is_machine_wastage': False,
            'wastage_operator': operator.pk,
        }, format='json')
        self.assertEqual(patch_resp.status_code, 200)
        job.refresh_from_db()
        self.assertEqual(job.wastage_operator_display, 'Ravi Kumar')

        # 5. WastageRecord should update quantity, operator, and reason
        wastage.refresh_from_db()
        self.assertEqual(wastage.quantity, Decimal('12.00'))
        self.assertEqual(wastage.wastage_type, WastageRecord.WastageType.PRINT)
        self.assertIn('Ravi Kumar', wastage.reason)

    def test_daybook_module_cash_gpay_and_finance_reflection(self):
        from .services import ensure_default_cash_accounts
        ensure_default_cash_accounts()

        # 1. Add manual income entries matching user screenshot: Luxe 300 (GPay), Honey 200 (Cash)
        inc1_resp = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income',
            'particulars': 'Luxe',
            'amount': '300.00',
            'payment_method': 'GPay',
            'date': '2026-11-21',
        }, format='json')
        self.assertEqual(inc1_resp.status_code, 201, inc1_resp.data)
        self.assertEqual(inc1_resp.data['payment_method'], 'GPay')

        inc2_resp = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income',
            'particulars': 'Honey',
            'amount': '200.00',
            'payment_method': 'Cash',
            'date': '2026-11-21',
        }, format='json')
        self.assertEqual(inc2_resp.status_code, 201, inc2_resp.data)
        self.assertEqual(inc2_resp.data['payment_method'], 'Cash')

        # 2. Add manual expense entries matching user screenshot: Madha 50 (Cash), Square 100 (GPay), Porter 90 (Cash)
        exp1_resp = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'expense',
            'particulars': 'Madha',
            'amount': '50.00',
            'payment_method': 'Cash',
            'date': '2026-11-21',
        }, format='json')
        self.assertEqual(exp1_resp.status_code, 201, exp1_resp.data)

        exp2_resp = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'expense',
            'particulars': 'Square',
            'amount': '100.00',
            'payment_method': 'GPay',
            'date': '2026-11-21',
        }, format='json')
        self.assertEqual(exp2_resp.status_code, 201, exp2_resp.data)

        exp3_resp = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'expense',
            'particulars': 'Porter',
            'amount': '90.00',
            'payment_method': 'Cash',
            'date': '2026-11-21',
        }, format='json')
        self.assertEqual(exp3_resp.status_code, 201, exp3_resp.data)
        porter_id = exp3_resp.data['id']

        # 3. Query Day Book on 2026-11-21
        daybook_resp = self.client.get(reverse('libinjobs:daybook-list'), {'date': '2026-11-21'})
        self.assertEqual(daybook_resp.status_code, 200)
        data = daybook_resp.data
        self.assertEqual(len(data['incomes']), 2)
        self.assertEqual(len(data['expenses']), 3)
        self.assertEqual(data['total_income'], 500.0)
        self.assertEqual(data['total_expenses'], 240.0)
        self.assertEqual(data['net_earned'], 260.0)
        self.assertEqual(data['summary']['cash_income'], 200.0)
        self.assertEqual(data['summary']['gpay_income'], 300.0)
        self.assertEqual(data['summary']['cash_expense'], 140.0)
        self.assertEqual(data['summary']['gpay_expense'], 100.0)
        self.assertEqual(data['summary']['net_cash'], 60.0)
        self.assertEqual(data['summary']['net_gpay'], 200.0)

        # 4. Verify reflection in Finance module (unified ledger)
        finance_resp = self.client.get(reverse('libinjobs:financeentry-unified-ledger'))
        self.assertEqual(finance_resp.status_code, 200)
        reasons = [e['reason'] for e in finance_resp.data['entries']]
        self.assertTrue(any('Luxe' in r for r in reasons))
        self.assertTrue(any('Honey' in r for r in reasons))
        self.assertTrue(any('Porter' in r for r in reasons))

        # Check payment method on unified ledger entries
        luxe_entry = next(e for e in finance_resp.data['entries'] if 'Luxe' in e['reason'])
        self.assertEqual(luxe_entry['method'], 'GPay')
        honey_entry = next(e for e in finance_resp.data['entries'] if 'Honey' in e['reason'])
        self.assertEqual(honey_entry['method'], 'Cash')

        # 5. Delete an entry and verify reversal
        del_resp = self.client.delete(reverse('libinjobs:daybook-detail', args=(porter_id,)))
        self.assertEqual(del_resp.status_code, 200)

        daybook_after_del = self.client.get(reverse('libinjobs:daybook-list'), {'date': '2026-11-21'})
        self.assertEqual(daybook_after_del.data['total_expenses'], 150.0)
        self.assertEqual(daybook_after_del.data['net_earned'], 350.0)

    def test_edit_vendor_payment_reflects_in_finance_and_out_job(self):
        from .services import ensure_default_cash_accounts
        ensure_default_cash_accounts()
        petty = CashAccount.objects.filter(account_type='petty').first()
        bank = CashAccount.objects.filter(account_type='net_bank').first()
        petty.balance = Decimal('1000.00')
        petty.save()
        bank.balance = Decimal('2000.00')
        bank.save()

        # 1. Create OutJob with opening vendor advance of 300 in Cash
        out_resp = self.client.post(reverse('libinjobs:outjob-list'), {
            'customer_name': 'Out Supplier Client',
            'job_type': 'Signboard',
            'quantity': 1,
            'total_amount': '1500.00',
            'advance': '500.00',
            'customer_payment_method': 'Cash',
            'vendor': 'Metal Works',
            'vendor_total_payment': '1000.00',
            'vendor_advance': '300.00',
            'vendor_payment_method': 'Cash',
        }, format='json')
        self.assertEqual(out_resp.status_code, 201, out_resp.data)
        job_id = out_resp.data['id']
        job = OutJob.objects.get(pk=job_id)
        self.assertEqual(job.vendor_advance, Decimal('300.00'))

        vp = VendorPayment.objects.filter(out_job=job).first()
        self.assertIsNotNone(vp)
        self.assertEqual(vp.amount, Decimal('300.00'))
        self.assertEqual(vp.cash_account, petty)

        petty.refresh_from_db()
        # Petty was 1000 + 500 (customer advance) - 300 (vendor advance) = 1200
        self.assertEqual(petty.balance, Decimal('1200.00'))

        # 2. Edit Vendor Payment directly: change amount to 500 and method to GPay
        vp_patch_resp = self.client.patch(reverse('libinjobs:vendorpayment-detail', args=(vp.pk,)), {
            'amount': '500.00',
            'method': 'GPay',
        }, format='json')
        self.assertEqual(vp_patch_resp.status_code, 200, vp_patch_resp.data)

        vp.refresh_from_db()
        self.assertEqual(vp.amount, Decimal('500.00'))
        self.assertEqual(vp.method, 'GPay')
        self.assertEqual(vp.cash_account, bank)

        # Petty cash 300 restored: 1200 + 300 = 1500
        petty.refresh_from_db()
        self.assertEqual(petty.balance, Decimal('1500.00'))

        # Bank deducted 500: 2000 - 500 = 1500
        bank.refresh_from_db()
        self.assertEqual(bank.balance, Decimal('1500.00'))

        # Out Job vendor_advance updated to 500
        job.refresh_from_db()
        self.assertEqual(job.vendor_advance, Decimal('500.00'))

        # 3. Check reflection in Finance unified ledger
        fin_resp = self.client.get(reverse('libinjobs:financeentry-unified-ledger'))
        self.assertEqual(fin_resp.status_code, 200)
        vp_ledger_entry = next((e for e in fin_resp.data['entries'] if e['id'] == f'vp-{vp.pk}'), None)
        self.assertIsNotNone(vp_ledger_entry)
        self.assertEqual(vp_ledger_entry['debit'], 500.0)
        self.assertEqual(vp_ledger_entry['method'], 'GPay')

        # 4. Edit OutJob directly: update vendor_advance to 700 with GPay
        job_patch_resp = self.client.patch(reverse('libinjobs:outjob-detail', args=(job_id,)), {
            'vendor_advance': '700.00',
            'vendor_payment_method': 'GPay',
        }, format='json')
        self.assertEqual(job_patch_resp.status_code, 200, job_patch_resp.data)

        job.refresh_from_db()
        self.assertEqual(job.vendor_advance, Decimal('700.00'))
        vp.refresh_from_db()
        self.assertEqual(vp.amount, Decimal('700.00'))

        bank.refresh_from_db()
        # Bank was 1500, now 700 total paid: 2000 - 700 = 1300
        self.assertEqual(bank.balance, Decimal('1300.00'))

        # 5. Delete vendor payment and verify reversal
        del_resp = self.client.delete(reverse('libinjobs:vendorpayment-detail', args=(vp.pk,)))
        self.assertEqual(del_resp.status_code, 204)
        job.refresh_from_db()
        self.assertEqual(job.vendor_advance, Decimal('0.00'))
        bank.refresh_from_db()
        self.assertEqual(bank.balance, Decimal('2000.00'))

    def test_accept_job_starts_work_automatically(self):
        """Accepting a job from the job board automatically starts work without needing a start button click."""
        # 1. InJob auto-start on accept
        in_job = InJob.objects.create(
            customer_name='Auto Start Customer', job_type='Brochure',
            quantity=10, printing_status='pending', created_by=self.admin,
        )
        resp_in = self.client.post(reverse('libinjobs:injob-accept', args=(in_job.pk,)))
        self.assertEqual(resp_in.status_code, 200)
        in_job.refresh_from_db()
        self.assertEqual(in_job.accepted_by, self.admin)
        self.assertIsNotNone(in_job.accepted_at)
        self.assertIsNotNone(in_job.work_started_at)
        self.assertEqual(in_job.printing_status, 'in_progress')

        # 2. OutJob auto-start on accept
        out_job = OutJob.objects.create(
            customer_name='Out Auto Start Customer', vendor='Flex Vendor',
            job_type='Flex Banner', quantity=1, status='pending', created_by=self.admin,
        )
        resp_out = self.client.post(reverse('libinjobs:outjob-accept', args=(out_job.pk,)))
        self.assertEqual(resp_out.status_code, 200)
        out_job.refresh_from_db()
        self.assertEqual(out_job.accepted_by, self.admin)
        self.assertIsNotNone(out_job.accepted_at)
        self.assertIsNotNone(out_job.work_started_at)
        self.assertEqual(out_job.status, 'in_progress')

    def test_edit_job_advance_or_full_payment_updates_finance(self):
        """User can edit advance or set full payment on InJob and OutJob without getting blocked by payment workflow error."""
        petty = self.account
        petty.balance = Decimal('500.00')
        petty.save()

        # 1. Create InJob with total 1000 and opening advance 200 via Cash
        in_job = InJob.objects.create(
            customer_name='Payment Edit Client', job_type='Business Cards',
            quantity=100, total_amount=Decimal('1000.00'), advance=Decimal('0.00'),
            payment_status='unpaid', created_by=self.admin,
        )
        from .services import record_customer_payment
        from .models import CustomerPayment
        record_customer_payment(
            job=in_job, amount=Decimal('200.00'), payment_type=CustomerPayment.PaymentType.ADVANCE,
            payment_date='2026-11-23', user=self.admin, method='Cash', cash_account=petty,
        )
        in_job.refresh_from_db()
        self.assertEqual(in_job.advance, Decimal('200.00'))
        self.assertEqual(in_job.payment_status, 'partial')
        petty.refresh_from_db()
        self.assertEqual(petty.balance, Decimal('700.00')) # 500 + 200

        # 2. Edit advance to 500 (partial advance)
        resp_patch1 = self.client.patch(reverse('libinjobs:injob-detail', args=(in_job.pk,)), {
            'advance': '500.00',
            'payment_method': 'Cash',
        }, format='json')
        self.assertEqual(resp_patch1.status_code, 200, resp_patch1.data)
        in_job.refresh_from_db()
        self.assertEqual(in_job.advance, Decimal('500.00'))
        self.assertEqual(in_job.payment_status, 'partial')
        petty.refresh_from_db()
        self.assertEqual(petty.balance, Decimal('1000.00')) # 500 original + 500 = 1000

        # 3. Edit advance to 1000 (full payment!)
        resp_patch2 = self.client.patch(reverse('libinjobs:injob-detail', args=(in_job.pk,)), {
            'advance': '1000.00',
            'payment_method': 'Cash',
        }, format='json')
        self.assertEqual(resp_patch2.status_code, 200, resp_patch2.data)
        in_job.refresh_from_db()
        self.assertEqual(in_job.advance, Decimal('1000.00'))
        self.assertEqual(in_job.payment_status, 'paid')
        petty.refresh_from_db()
        self.assertEqual(petty.balance, Decimal('1500.00')) # 500 original + 1000 = 1500        # 4. Create an InJob with no initial advance / payments and edit advance
        in_job_zero = InJob.objects.create(
            customer_name='Unpaid Client', job_type='Flyers',
            quantity=50, total_amount=Decimal('600.00'), advance=Decimal('0.00'),
            payment_status='unpaid', created_by=self.admin,
        )
        resp_patch_zero = self.client.patch(reverse('libinjobs:injob-detail', args=(in_job_zero.pk,)), {
            'advance': '300.00',
            'payment_method': 'Cash',
        }, format='json')
        self.assertEqual(resp_patch_zero.status_code, 200, resp_patch_zero.data)
        in_job_zero.refresh_from_db()
        self.assertEqual(in_job_zero.advance, Decimal('300.00'))
        self.assertEqual(in_job_zero.payment_status, 'partial')
        self.assertEqual(in_job_zero.payments.count(), 1)

    def test_delivery_time_job_value_sheet_count_stock_and_daybook(self):
        """Verify delivery time on jobs, job value & type on deliveries, stock deduction by sheet count, and manual DayBook classification."""
        from datetime import time
        from .models import Delivery, StockCategory

        # 1. Delivery time on InJob and OutJob
        in_job = InJob.objects.create(
            customer_name='Delivery Time Client', job_type='Brochures',
            quantity=100, sheet_count=25, delivery_time=time(15, 30),
            total_amount=Decimal('800.00'), created_by=self.admin,
        )
        self.assertEqual(in_job.delivery_time, time(15, 30))

        out_job = OutJob.objects.create(
            customer_name='Out Delivery Client', vendor='Vendor A',
            job_type='Sign Board', quantity=2, delivery_time=time(18, 0),
            total_amount=Decimal('1500.00'), created_by=self.admin,
        )
        self.assertEqual(out_job.delivery_time, time(18, 0))

        # 2. Delivery grid serializer has job_value and job_type
        deliv = Delivery.objects.create(
            in_job=in_job, contact_person='Receiver', created_by=self.admin,
        )
        resp_deliv = self.client.get(reverse('libinjobs:delivery-detail', args=(deliv.pk,)))
        self.assertEqual(resp_deliv.status_code, 200)
        self.assertEqual(resp_deliv.data['job_type'], 'Brochures')
        self.assertEqual(Decimal(str(resp_deliv.data['job_value'])), Decimal('800.00'))

        # 3. Stock deduction uses sheet_count instead of quantity
        cat = StockCategory.objects.create(name='Board')
        stock = StockItem.objects.create(name='300 GSM Art Board', category=cat, current_stock=Decimal('500.00'))
        
        # Create InJob with quantity 500 cards, but sheet_count 40 sheets
        resp_injob = self.client.post(reverse('libinjobs:injob-list'), {
            'customer_name': 'Stock Sheet Client',
            'job_type': 'Visiting Cards',
            'stock_item': stock.pk,
            'quantity': 500,
            'sheet_count': 40,
            'side_mode': 'SS',
            'delivery_time': '16:45',
        }, format='json')
        self.assertEqual(resp_injob.status_code, 201, resp_injob.data)
        stock.refresh_from_db()
        # Should deduct 40 sheets, NOT 500! Balance = 500 - 40 = 460
        self.assertEqual(stock.current_stock, Decimal('460.00'))

        # 4. DayBook is purely manual, does not link customer payments, resets to 0 on new date
        # Check an empty date
        resp_db_empty = self.client.get(reverse('libinjobs:daybook-list'), {'date': '2026-11-25'})
        self.assertEqual(resp_db_empty.status_code, 200)
        self.assertEqual(resp_db_empty.data['total_income'], 0)
        self.assertEqual(resp_db_empty.data['total_expenses'], 0)
        self.assertEqual(len(resp_db_empty.data['incomes']), 0)

        # Create manual entry with Petty Cash
        resp_add_petty = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income',
            'particulars': 'Luxe Scrap Sale',
            'amount': '300.00',
            'payment_method': 'Petty Cash',
            'date': '2026-11-25',
        }, format='json')
        self.assertEqual(resp_add_petty.status_code, 201)

        # Create manual entry with First Payment
        resp_add_first = self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income',
            'particulars': 'Pooja First Receipt',
            'amount': '200.00',
            'payment_method': 'First Payment',
            'date': '2026-11-25',
        }, format='json')
        self.assertEqual(resp_add_first.status_code, 201)

        # Retrieve DayBook and verify classification
        resp_db = self.client.get(reverse('libinjobs:daybook-list'), {'date': '2026-11-25'})
        self.assertEqual(resp_db.status_code, 200)
        self.assertEqual(resp_db.data['total_income'], 500.00)
        self.assertEqual(len(resp_db.data['incomes']), 2)

        petty_entry = next(i for i in resp_db.data['incomes'] if i['particulars'] == 'Luxe Scrap Sale')
        self.assertEqual(petty_entry['petty_cash_amount'], 300.00)
        self.assertIsNone(petty_entry['first_payment_amount'])

        first_entry = next(i for i in resp_db.data['incomes'] if i['particulars'] == 'Pooja First Receipt')
        self.assertEqual(first_entry['first_payment_amount'], 200.00)
        self.assertIsNone(first_entry['petty_cash_amount'])

    def test_injob_number_generation_no_duplicate_on_gap_or_deletion(self):
        """Verify job_number does not collide even if an earlier job was deleted or gaps exist."""
        from datetime import date
        target_date = date(2026, 11, 25)

        # Create jobs 1, 2, 3
        j1 = InJob.objects.create(customer_name='C1', job_type='T1', job_date=target_date, created_by=self.admin)
        j2 = InJob.objects.create(customer_name='C2', job_type='T2', job_date=target_date, created_by=self.admin)
        j3 = InJob.objects.create(customer_name='C3', job_type='T3', job_date=target_date, created_by=self.admin)

        self.assertTrue(j1.job_number.startswith('LP(R)-0001_25112026'))
        self.assertTrue(j2.job_number.startswith('LP(R)-0002_25112026'))
        self.assertTrue(j3.job_number.startswith('LP(R)-0003_25112026'))

        # Delete job 2 -> remaining count is 2 (jobs 1 and 3)
        j2.delete()
        self.assertEqual(InJob.objects.filter(job_date=target_date).count(), 2)

        # Next job must NOT try to use LP(R)-0003_25112026 (which would fail with Duplicate entry)
        # It must generate LP(R)-0004_25112026!
        j4 = InJob.objects.create(customer_name='C4', job_type='T4', job_date=target_date, created_by=self.admin)
        self.assertTrue(j4.job_number.startswith('LP(R)-0004_25112026'))

    def test_daybook_carry_forward_petty_and_first_payment_gpay_resets(self):
        """Petty Cash and First Payment carry forward to the next day, while GPay resets to 0."""
        # Day 1 (2026-11-26): Petty Cash +2000, First Payment +1000, GPay +500
        self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income', 'particulars': 'Day1 Petty', 'amount': '2000.00',
            'payment_method': 'Petty Cash', 'date': '2026-11-26',
        }, format='json')
        self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income', 'particulars': 'Day1 First', 'amount': '1000.00',
            'payment_method': 'First Payment', 'date': '2026-11-26',
        }, format='json')
        self.client.post(reverse('libinjobs:daybook-list'), {
            'entry_type': 'income', 'particulars': 'Day1 GPay', 'amount': '500.00',
            'payment_method': 'GPay', 'date': '2026-11-26',
        }, format='json')

        # Day 2 (2026-11-27): No new entries
        resp_next = self.client.get(reverse('libinjobs:daybook-list'), {'date': '2026-11-27'})
        self.assertEqual(resp_next.status_code, 200)
        summary = resp_next.data['summary']
        self.assertEqual(summary['opening_petty_cash'], 2000.00)
        self.assertEqual(summary['opening_first_payment'], 1000.00)
        self.assertEqual(summary['net_petty_cash'], 2000.00)
        self.assertEqual(summary['net_first_payment'], 1000.00)
        self.assertEqual(summary['gpay_income'], 0.00)
        self.assertEqual(summary['net_gpay'], 0.00)

    def test_injob_includes_created_by_username(self):
        job = InJob.objects.create(customer_name='User Test', job_type='Flyers', created_by=self.admin)
        resp = self.client.get(reverse('libinjobs:injob-list'))
        self.assertEqual(resp.status_code, 200)
        row = next(item for item in resp.data if item['id'] == job.id)
        self.assertEqual(row['created_by_username'], self.admin.username)

    def test_stock_adjust_reason_optional(self):
        stock = StockItem.objects.create(name='Art Paper', category=StockItem.Category.PAPER, current_stock=100, min_stock=10)
        resp = self.client.post(
            reverse('libinjobs:stockitem-adjust', args=[stock.id]),
            {'movement_type': 'in', 'quantity': '25.00'},
            format='json',
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data['reason'], '')
        self.assertEqual(Decimal(resp.data['balance_after']), Decimal('125.00'))

    def test_pipeline_job_delete_removes_from_db(self):
        pipeline_job = PipelineJob.objects.create(
            client_name='Delete Me',
            job_type='Brochure',
            quantity=100,
            created_by=self.admin,
        )
        resp = self.client.delete(reverse('libinjobs:pipelinejob-detail', args=[pipeline_job.id]))
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(PipelineJob.objects.filter(id=pipeline_job.id).exists())

    def test_in_job_with_zero_payment_does_not_move_to_delivery(self):
        job = InJob.objects.create(
            customer_name='Zero Pay',
            job_type='Cards',
            total_amount=Decimal('0.00'),
            advance=Decimal('0.00'),
            created_by=self.admin,
        )
        self.client.post(reverse('libinjobs:injob-accept', args=(job.pk,)))
        self.client.post(reverse('libinjobs:injob-start', args=(job.pk,)))
        self.client.patch(reverse('libinjobs:injob-detail', args=(job.pk,)), {'printing_status': 'completed'}, format='json')
        finished = self.client.patch(reverse('libinjobs:injob-detail', args=(job.pk,)), {'finishing_status': 'completed'}, format='json')
        self.assertEqual(finished.status_code, 200)
        self.assertIsNone(finished.data['delivery_status'])
        self.assertFalse(Delivery.objects.filter(in_job=job).exists())

    def test_in_job_with_nonzero_full_payment_moves_to_delivery(self):
        job = InJob.objects.create(
            customer_name='Paid Customer',
            job_type='Cards',
            total_amount=Decimal('250.00'),
            advance=Decimal('250.00'),
            created_by=self.admin,
        )
        self.client.post(reverse('libinjobs:injob-accept', args=(job.pk,)))
        self.client.post(reverse('libinjobs:injob-start', args=(job.pk,)))
        self.client.patch(reverse('libinjobs:injob-detail', args=(job.pk,)), {'printing_status': 'completed'}, format='json')
        finished = self.client.patch(reverse('libinjobs:injob-detail', args=(job.pk,)), {'finishing_status': 'completed'}, format='json')
        self.assertEqual(finished.status_code, 200)
        self.assertEqual(finished.data['delivery_status'], Delivery.Status.READY)
        self.assertTrue(Delivery.objects.filter(in_job=job, status=Delivery.Status.READY).exists())

    def test_release_completed_in_jobs_to_delivery_sends_all_eligible(self):
        # 2 eligible completed paid jobs, 1 completed zero-payment job, 1 incomplete paid job
        j1 = InJob.objects.create(
            customer_name='Eligible 1', job_type='Flyers',
            printing_status=InJob.ProductionStatus.COMPLETED, finishing_status=InJob.ProductionStatus.COMPLETED,
            total_amount=Decimal('200.00'), advance=Decimal('200.00'), created_by=self.admin,
        )
        j2 = InJob.objects.create(
            customer_name='Eligible 2', job_type='Cards',
            printing_status=InJob.ProductionStatus.COMPLETED, finishing_status=InJob.ProductionStatus.COMPLETED,
            total_amount=Decimal('300.00'), advance=Decimal('300.00'), created_by=self.admin,
        )
        j3_unpaid = InJob.objects.create(
            customer_name='Zero Pay', job_type='Posters',
            printing_status=InJob.ProductionStatus.COMPLETED, finishing_status=InJob.ProductionStatus.COMPLETED,
            total_amount=Decimal('0.00'), advance=Decimal('0.00'), created_by=self.admin,
        )
        j4_incomplete = InJob.objects.create(
            customer_name='Incomplete', job_type='Banners',
            printing_status=InJob.ProductionStatus.COMPLETED, finishing_status=InJob.ProductionStatus.PENDING,
            total_amount=Decimal('400.00'), advance=Decimal('400.00'), created_by=self.admin,
        )
        resp = self.client.post(reverse('libinjobs:injob-release-completed-to-delivery'))
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data['released_count'], 2)
        self.assertEqual(resp.data['skipped_count'], 1)
        self.assertTrue(Delivery.objects.filter(in_job=j1, status=Delivery.Status.READY).exists())
        self.assertTrue(Delivery.objects.filter(in_job=j2, status=Delivery.Status.READY).exists())
        self.assertFalse(Delivery.objects.filter(in_job=j3_unpaid).exists())
        self.assertFalse(Delivery.objects.filter(in_job=j4_incomplete).exists())

    def test_manual_invoice_creation_and_preview_data(self):
        resp = self.client.post(reverse('libinjobs:invoice-list'), {
            'customer_name_snapshot': 'Walk-in Client',
            'customer_contact_snapshot': '9876543210',
            'customer_address_snapshot': '123 Main St',
            'subtotal': '1000.00',
            'discount': '100.00',
            'gst_percent': '18.00',
            'payment_status': 'paid',
            'notes': 'Custom Flyer Print',
        }, format='json')
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertTrue(resp.data['invoice_no'].startswith('INV-'))
        self.assertEqual(resp.data['job_type'], 'manual')
        self.assertEqual(Decimal(resp.data['grand_total']), Decimal('1062.00'))

        preview = self.client.get(reverse('libinjobs:invoice-preview-data', args=[resp.data['id']]))
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(len(preview.data['line_items']), 1)
        self.assertEqual(preview.data['line_items'][0]['description'], 'Custom Flyer Print')

    def test_record_payment_reference_no_optional_and_allows_null(self):
        job = InJob.objects.create(
            customer_name='Ref Optional',
            job_type='Cards',
            total_amount=Decimal('500.00'),
            advance=Decimal('0.00'),
            created_by=self.admin,
        )
        resp = self.client.post(reverse('libinjobs:customerpayment-list'), {
            'job_type': 'in',
            'job_id': job.id,
            'amount': '100.00',
            'payment_date': '2026-12-10',
            'method': 'Cash',
            'reference_no': None,
            'cash_account': self.account.id,
        }, format='json')
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data['reference_no'], '')






