import { BASE_JOB_ID, type Letter, type ResumeDoc } from './types';

export function defaultLetter(): Letter {
  return {
    date: '',
    recipient: 'Hiring Team\n{{company}}',
    greeting: 'Dear Hiring Manager,',
    body: [
      'I am excited to apply for the {{role}} position at {{company}}. As a data analyst who turns scattered operational data into reporting people actually use, I would welcome the chance to bring that work to your team.',
      'At Fiserv I unified performance metrics across dozens of data sources, automated the daily cross-team morning report, and rebuilt our capacity model with vector auto-regression to improve labor planning across multiple sites. I also built reusable Power BI report templates that cut manual report effort by 30%.',
      'I would love to talk about how I can help {{company}} make faster, better-informed decisions. Thank you for your time and consideration.',
    ].join('\n\n'),
    closing: 'Sincerely,',
  };
}

export function sampleDoc(): ResumeDoc {
  return {
    version: 2,
    header: {
      name: 'Sanjay Tatineni',
      contacts: ['(832) 833-3388', 'statineni1@gmail.com', 'linkedin.com/in/sanjaytatineni'],
    },
    sections: [
      { id: 'sec-exp', title: 'Work Experience', kind: 'experience' },
      { id: 'sec-proj', title: 'Projects', kind: 'projects' },
      { id: 'sec-edu', title: 'Education', kind: 'education' },
      { id: 'sec-skills', title: 'Skills', kind: 'skills' },
    ],
    entries: [
      {
        id: 'e-fiserv-sr',
        sectionId: 'sec-exp',
        title: 'Fiserv | Output Solutions',
        rightTop: 'Stafford, TX',
        subtitle: 'Senior Data Analyst',
        rightBottom: 'December 2023 – Present',
        shortBullets: [
          'Unified performance reporting metrics across dozens of data sources and automated the daily cross-team morning report',
          'Rebuilt capacity model with vector auto-regression to improve product and labor planning across multiple sites',
        ],
        longBullets: [
          'Led the effort to unify performance reporting metrics across dozens of distinct data sources, facilitating comprehensive performance analysis',
          'Automated daily morning report by integrating data from multiple teams, streamlining cross-team insights and reducing manual reporting time',
          'Reworked capacity model using vector auto-regression model that newly factored dozen different product types and labor forecasts to improve product and labor planning across multiple sites',
        ],
      },
      {
        id: 'e-fiserv-intern',
        sectionId: 'sec-exp',
        title: 'Fiserv | Output Solutions',
        rightTop: 'Omaha, NE',
        subtitle: 'Data Analyst Intern',
        rightBottom: 'May 2023 – Dec 2023',
        shortBullets: [
          'Built hourly failure-monitoring and KPI reporting in Power BI, Report Server, and Power Automate across thousands of reports',
        ],
        longBullets: [
          'Designed and deployed a visual tool to provide hourly reports for failures, results, and details across thousands of dashboards and reports',
          'Built and delivered reports using Power BI, Report Server, and Power Automate to internal and external clients to provide KPI-driven visuals',
          'Worked with robotic automation processing to optimize thousands of workflows and daily processes, contributing to increased efficiency and productivity',
        ],
      },
      {
        id: 'e-harmony',
        sectionId: 'sec-exp',
        title: 'Harmony Public Schools',
        rightTop: 'Plano, TX',
        subtitle: 'Substitute Teacher',
        rightBottom: 'Aug 2022 – Feb 2023',
        shortBullets: [
          'Kept classrooms organized and engaged, adapting teaching methods to individual student needs',
        ],
        longBullets: [
          'Maintained an organized and positive classroom environment, promoting active student engagement, minimizing disruptions, and fostering a supportive learning atmosphere',
          'Employed a diverse range of teaching methods to cater to the unique learning needs of individual students, ensuring a more personalized and effective educational experience',
        ],
      },
      {
        id: 'e-proj-templates',
        sectionId: 'sec-proj',
        title: 'Templatization of Key Reports @ Fiserv',
        rightTop: 'Power BI, Snowflake, Visual Basic',
        subtitle: '',
        rightBottom: 'Jun 2024 – Present',
        shortBullets: [
          'Built reusable Power BI paginated report templates, reducing manual report effort by 30%',
        ],
        longBullets: [
          'Developed reusable Power BI paginated report templates, streamlining report generation and reducing manual effort by 30%',
          'Optimized report creation processes by implementing standardized templates, cutting labor hours and improving consistency across reporting tasks',
          'Collaborated with cross-functional teams to identify reporting needs and tailor Power BI templates to meet diverse business requirements, leading to a more efficient workflow',
        ],
      },
      {
        id: 'e-proj-kpi',
        sectionId: 'sec-proj',
        title: 'Executive KPI Dashboard @ Fiserv',
        rightTop: 'Power BI, Snowflake',
        subtitle: '',
        rightBottom: 'Dec 2023 – May 2024',
        shortBullets: [
          'Built ETL pipelines for machine data across 9 sites feeding executive KPI reporting',
        ],
        longBullets: [
          'Designed and implemented ETL pipelines for machine data information, across 9 different sites, used for KPI reporting',
          'Led the effort to unify performance reporting metrics across dozens of distinct data sources, facilitating comprehensive performance analysis of operations',
        ],
      },
      {
        id: 'e-proj-tickets',
        sectionId: 'sec-proj',
        title: 'Technical Engineer Ticket Metrics @ Fiserv',
        rightTop: 'Power BI',
        subtitle: '',
        rightBottom: 'Oct 2023 – Dec 2023',
        shortBullets: [
          'Automated engineering ticket metrics across plastic and print sites, saving thousands of hours of manual reporting',
        ],
        longBullets: [
          'Provided dedicated engineering support to help increase efficiency of various workflows and daily tasks using automation and business intelligence, saving thousands of hours’ worth of manual reports',
          'Unified metrics across plastic and print sites, allowing production and engineers to identify key issues',
        ],
      },
      {
        id: 'e-proj-monitor',
        sectionId: 'sec-proj',
        title: 'Report and Automation Monitoring @ Fiserv',
        rightTop: 'Power BI, Power Automate, UIPath',
        subtitle: '',
        rightBottom: 'May 2023 – Aug 2023',
        shortBullets: ['Cut daily report failures from 50 to zero with a Power BI monitoring dashboard'],
        longBullets: [
          'Designed a Power BI Dashboard that tracks 1000’s of reports across three environments',
          'Decreased daily failures from 50 to none by identifying inconsistencies in report building',
        ],
      },
      {
        id: 'e-utd',
        sectionId: 'sec-edu',
        title: 'The University of Texas at Dallas',
        rightTop: 'Summer 2022 – August 2023',
        subtitle: 'MS Data Science',
        rightBottom: 'GPA: 3.6',
        shortBullets: [],
        longBullets: [],
      },
      {
        id: 'e-tamu',
        sectionId: 'sec-edu',
        title: 'Texas A&M University – College Station',
        rightTop: 'Summer 2022 – August 2023',
        subtitle: 'BS Biology',
        rightBottom: '',
        shortBullets: [],
        longBullets: [],
      },
      {
        id: 'e-sk-prog',
        sectionId: 'sec-skills',
        title: 'Programming',
        rightTop: '', subtitle: '', rightBottom: '',
        shortBullets: ['Python, R, SQL'],
        longBullets: ['Python, R, SQL'],
      },
      {
        id: 'e-sk-viz',
        sectionId: 'sec-skills',
        title: 'Data Visualization',
        rightTop: '', subtitle: '', rightBottom: '',
        shortBullets: ['Power BI, Tableau'],
        longBullets: ['Power BI, Tableau, Matplotlib'],
      },
      {
        id: 'e-sk-other',
        sectionId: 'sec-skills',
        title: 'Other Technologies',
        rightTop: '', subtitle: '', rightBottom: '',
        shortBullets: ['Snowflake, AWS, Power Automate'],
        longBullets: ['Snowflake, AWS (S3, EC2, Lambda), Power Automate'],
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
              { id: 'pi-1', entryId: 'e-fiserv-sr', variant: 'long' },
              { id: 'pi-2', entryId: 'e-fiserv-intern', variant: 'long' },
              { id: 'pi-3', entryId: 'e-harmony', variant: 'short' },
            ],
          },
          {
            id: 'p-proj',
            sectionId: 'sec-proj',
            items: [
              { id: 'pi-4', entryId: 'e-proj-templates', variant: 'long' },
              { id: 'pi-5', entryId: 'e-proj-kpi', variant: 'short' },
            ],
          },
          {
            id: 'p-edu',
            sectionId: 'sec-edu',
            items: [
              { id: 'pi-6', entryId: 'e-utd', variant: 'long' },
              { id: 'pi-7', entryId: 'e-tamu', variant: 'long' },
            ],
          },
          {
            id: 'p-skills',
            sectionId: 'sec-skills',
            items: [
              { id: 'pi-8', entryId: 'e-sk-prog', variant: 'long' },
              { id: 'pi-9', entryId: 'e-sk-viz', variant: 'long' },
              { id: 'pi-10', entryId: 'e-sk-other', variant: 'long' },
            ],
          },
        ],
      },
    ],
  };
}
