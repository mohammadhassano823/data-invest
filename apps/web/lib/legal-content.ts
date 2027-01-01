/**
 * Initial website drafts of the four policy pages. They are NOT confirmed legal documents.
 * The client's legal adviser must review and approve them before real-money operations begin.
 * Terms, Privacy and Risk Disclosure can be replaced from the admin Legal screen: a published version there is shown instead of this text.
 * Text in [square brackets] is a placeholder that needs company information.
 */
export type LegalSlug = 'terms' | 'privacy' | 'risk-disclosure' | 'kyc-aml';
export interface LegalSection { h: string; p?: string[]; list?: string[]; after?: string[] }
export interface LegalDraft { title: string; metaDescription: string; introHeading: string; intro: string[]; sections: LegalSection[]; contactLine?: string }

/** The contact email given by the client. The admin Settings email, when set, is shown instead. */
export const COMPANY_EMAIL = 'corporationdatabase9@gmail.com';

export const LEGAL: Record<LegalSlug, LegalDraft> = {
  'kyc-aml': {
    title: 'Know Your Customer (KYC) & Anti-Money Laundering (AML) Policy',
    metaDescription: 'How DataNexaPro verifies customer identity and protects its platform against fraud and financial crime.',
    introHeading: 'Introduction',
    intro: [
      'DataNexaPro is committed to maintaining appropriate customer verification procedures and protecting its platform against identity fraud, financial crime, money laundering and other unlawful activities.',
      'This policy explains the identity verification and compliance procedures applicable to customers using the DataNexaPro platform.',
    ],
    sections: [
      { h: 'Customer Identification', p: ['Customers may be required to provide identification information, including:'], list: ['Full legal name.', 'Date of birth.', 'Residential address.', 'Valid government-issued identification.', 'Contact information.', 'Other documents reasonably required for verification.'] },
      { h: 'Identity Verification', p: ['DataNexaPro may request supporting documents to verify customer identity and assess account ownership.', 'Verification may include identity documents, proof of address and additional information where necessary.'] },
      { h: 'Anti-Money Laundering', p: ['DataNexaPro aims to prevent its platform from being used for money laundering, terrorist financing, fraud or other unlawful financial activities.', 'Transactions may be reviewed where unusual or suspicious activity is identified.'] },
      { h: 'Source of Funds', p: ['Customers may be asked to provide information or documentation explaining the source of funds used for deposits and investments.'] },
      { h: 'Account Monitoring', p: ['DataNexaPro may monitor account activity and transactions for security and compliance purposes.'] },
      { h: 'Verification Restrictions', p: ['Accounts may be restricted, suspended or rejected where required verification information is incomplete, inconsistent or cannot be satisfactorily verified.'] },
      { h: 'Customer Responsibilities', p: ['Customers must provide accurate information, maintain updated account details and cooperate with reasonable verification requests.'] },
      { h: 'Information Protection', p: ['Customer identification documents and personal information must be handled securely and accessed only by authorized personnel for legitimate purposes.'] },
      { h: 'Policy Updates', p: ['DataNexaPro may update this policy when its procedures or applicable legal requirements change.'] },
    ],
    contactLine: 'For questions about KYC or AML procedures:',
  },
  'risk-disclosure': {
    title: 'Investment Risk Disclosure',
    metaDescription: 'The risks of investing through DataNexaPro. Returns are not guaranteed and money can be lost.',
    introHeading: 'Important Notice',
    intro: ['Investing involves financial risk. Before making an investment through DataNexaPro, customers should carefully understand the risks associated with investment activities.'],
    sections: [
      { h: 'Investment Risk', p: ['The value and performance of investments may change due to market conditions, business performance, economic developments and other factors.'] },
      { h: 'Returns Are Not Guaranteed', p: ['Any projected returns, estimated profits or investment illustrations displayed on the platform must not be interpreted as guaranteed financial outcomes unless expressly supported by a valid and legally approved arrangement.'] },
      { h: 'Potential Financial Loss', p: ['Customers may experience lower-than-expected returns or financial losses. Depending on the applicable investment arrangement, invested capital may also be at risk.'] },
      { h: 'Business and Market Risk', p: ['Business operations and investments in other companies may be affected by financial, operational, economic and market-related developments.'] },
      { h: 'Liquidity Risk', p: ['Investment funds may not always be immediately available for withdrawal. Applicable investment terms, maturity periods and withdrawal procedures must be reviewed before investing.'] },
      { h: 'Performance Information', p: ['Historical performance, examples and projected figures do not guarantee future results.'] },
      { h: 'Independent Decisions', p: ['Customers should carefully review investment information and seek independent financial, legal or tax advice where appropriate.'] },
      { h: 'No Assumption of Regulatory Approval', p: ['The appearance of information on the DataNexaPro website does not itself establish that a particular investment product or activity is licensed, registered or approved by any regulator.'] },
      { h: 'Acceptance', p: ['By proceeding with an investment, customers acknowledge that they have reviewed the applicable investment terms and understand the associated risks.'] },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    metaDescription: 'What personal information DataNexaPro collects, how it is used and protected, and your rights.',
    introHeading: 'Introduction',
    intro: [
      'DataNexaPro respects the privacy of its customers and is committed to protecting personal information collected through its website, dashboards and mobile applications.',
      'This policy explains what information may be collected, how it is used, how it is protected and when it may be shared.',
    ],
    sections: [
      { h: 'Information We Collect', p: ['Depending on the services used, information may include:'], list: ['Name and contact details.', 'Email address and phone number.', 'Account credentials and authentication records.', 'Identity verification documents.', 'Residential and billing information.', 'Bank account information.', 'Deposit, withdrawal and investment records.', 'Agent referral and commission records.', 'Device, browser and technical information.'] },
      { h: 'How We Use Information', p: ['Information may be used to:'], list: ['Create and manage customer accounts.', 'Verify customer identities.', 'Process deposits and withdrawals.', 'Manage investment subscriptions.', 'Calculate and manage commissions.', 'Provide customer support.', 'Send account notifications.', 'Maintain platform security.', 'Meet applicable legal and compliance obligations.'] },
      { h: 'Information Sharing', p: ['Personal information may be shared with authorized service providers, financial institutions, verification providers and competent authorities where necessary and legally permitted.', 'DataNexaPro does not claim to sell customer personal information.'] },
      { h: 'Data Security', p: ['We use appropriate technical and organizational safeguards to protect information against unauthorized access, disclosure, alteration and loss.', 'However, no internet-based system can guarantee absolute security.'] },
      { h: 'Data Retention', p: ['Personal information is retained for as long as necessary for legitimate business purposes and applicable legal or regulatory requirements.'] },
      { h: 'Cookies and Technical Information', p: ['The website may use cookies or similar technologies for authentication, security, functionality and website performance.'] },
      { h: 'Customer Rights', p: ['Subject to applicable law, customers may request access to, correction of or deletion of their personal information.', 'Certain financial, identification and transaction records may need to be retained where legally required.'] },
      { h: 'Third-Party Services', p: ['External service providers may process information under their own privacy policies and applicable contractual arrangements.'] },
      { h: 'Policy Updates', p: ['This policy may be updated periodically. Updated versions will be published on this page.'] },
    ],
    contactLine: 'For privacy-related questions or requests:',
  },
  terms: {
    title: 'Terms and Conditions',
    metaDescription: 'The terms for using the DataNexaPro website, dashboards and mobile applications.',
    introHeading: 'Introduction',
    intro: [
      'These Terms and Conditions govern access to and use of the DataNexaPro website, dashboards and mobile applications.',
      'By creating an account or using the platform, users acknowledge that they have read and understood these terms.',
    ],
    sections: [
      { h: 'Account Registration', p: ['Customers must provide accurate and complete registration information.', 'Users are responsible for maintaining the confidentiality of their login credentials and protecting their accounts.'] },
      { h: 'Agent Referral Registration', p: ['Where agent invitation codes are required, customers and agents must use valid registration codes according to the platform\u2019s registration procedures.', 'Referral attribution and commission calculations are subject to the applicable system rules.'] },
      { h: 'Identity Verification', p: ['Users may be required to complete identity verification before accessing certain platform services.'] },
      { h: 'Investment Plans', p: ['Investment plans may specify:'], list: ['Minimum and maximum investment amounts.', 'Applicable investment periods.', 'Projected returns.', 'Maturity dates.', 'Payment schedules.', 'Other applicable conditions.'], after: ['Customers must review the terms of a plan before submitting an investment request.'] },
      { h: 'Investment Acceptance', p: ['An investment request is subject to the applicable approval and processing procedures.', 'The terms accepted by a customer for an approved investment will remain associated with that investment according to the applicable platform rules.'] },
      { h: 'Deposits and Withdrawals', p: ['Deposits and withdrawals are subject to verification, administrative processing and applicable transaction procedures.', 'Customers must provide accurate payment information.'] },
      { h: 'Returns and Payments', p: ['Returns, payment schedules and settlement arrangements are subject to the specific terms applicable to each investment.', 'Projected amounts must not be interpreted as guaranteed payments.'] },
      { h: 'Agent Commissions', p: ['Agents may earn direct commissions and referral commissions according to the commission rules configured by the Super Admin.', 'Commission eligibility, rates, conditions, approvals and payment statuses are governed by the applicable commission settings.'] },
      { h: 'Prohibited Activities', p: ['Users must not:'], list: ['Provide false or misleading information.', 'Use another person\u2019s identity.', 'Attempt unauthorized access.', 'Manipulate transactions or commission records.', 'Use the platform for unlawful purposes.', 'Interfere with platform security or operations.'] },
      { h: 'Account Restrictions', p: ['DataNexaPro may restrict or suspend accounts where suspicious activity, security concerns, violations of these terms or applicable legal requirements arise.'] },
      { h: 'Platform Availability', p: ['We aim to maintain platform availability but cannot guarantee uninterrupted operation. Maintenance, technical problems and external service disruptions may temporarily affect access.'] },
      { h: 'Changes to Terms', p: ['Updated terms may be published on the website. Changes to existing investment agreements must be handled according to the applicable agreed terms and platform rules.'] },
    ],
    contactLine: 'For questions regarding these Terms:',
  },
};
