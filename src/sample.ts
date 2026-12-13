import { BASE_JOB_ID, type Letter, type ResumeDoc } from './types';

export function defaultLetter(): Letter {
  return {
    date: '',
    recipient: 'Hiring Team\n{{company}}',
    greeting: 'Dear Hiring Manager,',
    body: [
      'I am excited to apply for the {{role}} position at {{company}}. I enjoy turning messy data into clear reporting that helps teams make decisions, and I would welcome the chance to bring that work to your team.',
      'In my current role I built the dashboards and data pipelines behind our weekly business review, automated reporting that used to take hours by hand, and worked closely with stakeholders to make sure the numbers answered their real questions.',
      'I would love to talk about how I can help {{company}}. Thank you for your time and consideration.',
    ].join('\n\n'),
    closing: 'Sincerely,',
  };
}

/** A generic example resume, shown on first use and after Reset. Every name and detail is made up. */
export function sampleDoc(): ResumeDoc {
  return {
    version: 2,
    header: {
      name: 'Alex Morgan',
      contacts: ['(555) 555-0100', 'alex.morgan@example.com', 'linkedin.com/in/your-profile'],
    },
    sections: [
      { id: 'sec-exp', title: 'Work Experience', kind: 'experience' },
      { id: 'sec-proj', title: 'Projects', kind: 'projects' },
      { id: 'sec-edu', title: 'Education', kind: 'education' },
      { id: 'sec-skills', title: 'Skills', kind: 'skills' },
    ],
    entries: [
      {
        id: 'e-exp-1',
        sectionId: 'sec-exp',
        title: 'Acme Corporation',
        rightTop: 'Springfield, ST',
        subtitle: 'Senior Data Analyst',
        rightBottom: 'Jan 2023 – Present',
        shortBullets: [
          'Built the dashboards and data pipelines behind the weekly business review for 30+ managers',
          'Automated recurring reports, saving about 10 hours of manual work per week',
        ],
        longBullets: [
          'Built the dashboards and SQL data pipelines behind the weekly business review, used by 30+ managers',
          'Automated recurring operational reports, saving about 10 hours of manual work per week',
          'Partnered with finance and operations to define shared metrics, replacing conflicting spreadsheets with one trusted source',
        ],
      },
      {
        id: 'e-exp-2',
        sectionId: 'sec-exp',
        title: 'Summit Analytics',
        rightTop: 'Riverton, ST',
        subtitle: 'Data Analyst',
        rightBottom: 'Jun 2020 – Dec 2022',
        shortBullets: ['Delivered client dashboards and ad hoc analysis for retail and healthcare clients'],
        longBullets: [
          'Delivered 20+ client dashboards for retail and healthcare clients',
          'Ran A/B test and cohort analyses that informed pricing and retention decisions',
          'Wrote reusable data-quality checks that caught errors before they reached client reports',
        ],
      },
      {
        id: 'e-exp-3',
        sectionId: 'sec-exp',
        title: 'Riverside Public Library',
        rightTop: 'Riverton, ST',
        subtitle: 'Library Assistant (part-time)',
        rightBottom: 'Sep 2018 – May 2020',
        shortBullets: ['Helped patrons find resources and kept circulation records accurate'],
        longBullets: [
          'Helped 50+ patrons a day find books, articles and online resources',
          'Kept circulation records accurate and organized monthly usage reports for library staff',
        ],
      },
      {
        id: 'e-proj-1',
        sectionId: 'sec-proj',
        title: 'Sales Performance Dashboard',
        rightTop: 'SQL, Tableau',
        subtitle: '',
        rightBottom: 'Mar 2024 – Jun 2024',
        shortBullets: ['Combined five data sources into one sales dashboard used in weekly planning'],
        longBullets: [
          'Combined five sales and inventory data sources into one dashboard used in weekly planning',
          'Cut the time to prepare the weekly sales summary from a day to under an hour',
        ],
      },
      {
        id: 'e-proj-2',
        sectionId: 'sec-proj',
        title: 'Demand Forecasting Model',
        rightTop: 'Python, scikit-learn',
        subtitle: '',
        rightBottom: 'Aug 2023 – Dec 2023',
        shortBullets: ['Forecast weekly product demand, reducing stockouts by 15%'],
        longBullets: [
          'Built a weekly demand forecast for 500+ products using seasonality and promotion features',
          'Reduced stockouts by 15% in the pilot region and scheduled automatic retraining',
        ],
      },
      {
        id: 'e-proj-3',
        sectionId: 'sec-proj',
        title: 'Report Automation',
        rightTop: 'Python, Power Automate',
        subtitle: '',
        rightBottom: 'Feb 2023 – May 2023',
        shortBullets: ['Automated a monthly reporting process end to end'],
        longBullets: [
          'Automated a monthly reporting process end to end, from data pull to emailed PDF',
          'Added alerts for failed runs so issues were fixed before stakeholders noticed',
        ],
      },
      {
        id: 'e-proj-4',
        sectionId: 'sec-proj',
        title: 'Customer Survey Analysis',
        rightTop: 'R, Excel',
        subtitle: '',
        rightBottom: 'Jan 2022 – Apr 2022',
        shortBullets: ['Analyzed 3,000 survey responses to find the top drivers of satisfaction'],
        longBullets: [
          'Analyzed 3,000 customer survey responses to find the top drivers of satisfaction',
          'Presented findings to leadership, leading to two changes in the onboarding process',
        ],
      },
      {
        id: 'e-edu-1',
        sectionId: 'sec-edu',
        title: 'State University',
        rightTop: 'Aug 2018 – May 2020',
        subtitle: 'MS Data Science',
        rightBottom: 'GPA: 3.7',
        shortBullets: [],
        longBullets: [],
      },
      {
        id: 'e-edu-2',
        sectionId: 'sec-edu',
        title: 'Riverside College',
        rightTop: 'Aug 2014 – May 2018',
        subtitle: 'BS Mathematics',
        rightBottom: '',
        shortBullets: [],
        longBullets: [],
      },
      {
        id: 'e-sk-prog',
        sectionId: 'sec-skills',
        title: 'Programming',
        rightTop: '', subtitle: '', rightBottom: '',
        shortBullets: ['Python, SQL, R'],
        longBullets: ['Python (pandas, scikit-learn), SQL, R'],
      },
      {
        id: 'e-sk-viz',
        sectionId: 'sec-skills',
        title: 'Data Visualization',
        rightTop: '', subtitle: '', rightBottom: '',
        shortBullets: ['Tableau, Power BI'],
        longBullets: ['Tableau, Power BI, Matplotlib'],
      },
      {
        id: 'e-sk-tools',
        sectionId: 'sec-skills',
        title: 'Tools',
        rightTop: '', subtitle: '', rightBottom: '',
        shortBullets: ['Excel, Git, Snowflake'],
        longBullets: ['Excel, Git, Snowflake, AWS (S3, Redshift)'],
      },
    ],
    activeJobId: BASE_JOB_ID,
    jobs: [
      {
        id: BASE_JOB_ID,
        company: '',
        role: '',
        description: '',
        fit: 1,
        density: 1,
        letter: defaultLetter(),
        page: [
          {
            id: 'p-exp',
            sectionId: 'sec-exp',
            items: [
              { id: 'pi-1', entryId: 'e-exp-1', variant: 'long' },
              { id: 'pi-2', entryId: 'e-exp-2', variant: 'long' },
              { id: 'pi-3', entryId: 'e-exp-3', variant: 'short' },
            ],
          },
          {
            id: 'p-proj',
            sectionId: 'sec-proj',
            items: [
              { id: 'pi-4', entryId: 'e-proj-1', variant: 'long' },
              { id: 'pi-5', entryId: 'e-proj-2', variant: 'short' },
            ],
          },
          {
            id: 'p-edu',
            sectionId: 'sec-edu',
            items: [
              { id: 'pi-6', entryId: 'e-edu-1', variant: 'long' },
              { id: 'pi-7', entryId: 'e-edu-2', variant: 'long' },
            ],
          },
          {
            id: 'p-skills',
            sectionId: 'sec-skills',
            items: [
              { id: 'pi-8', entryId: 'e-sk-prog', variant: 'long' },
              { id: 'pi-9', entryId: 'e-sk-viz', variant: 'long' },
              { id: 'pi-10', entryId: 'e-sk-tools', variant: 'long' },
            ],
          },
        ],
      },
    ],
  };
}
