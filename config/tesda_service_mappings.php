<?php

// Exact credential titles, levels and COC units. Services are stable catalog slugs.
// A mapping indicates relevant competency within a service, never licensing or coverage of every task.
return [
    'Driving' => [
        'nc' => ['II' => ['driving']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR%20-%20DRIVING%20NC%20II.pdf#page=3',
    ],
    'Plumbing' => [
        'nc' => ['II' => ['plumbing'], 'III' => ['plumbing']],
        'source' => 'https://www.tesda.gov.ph/Downloadables/TRs/TR%20Plumbing%20NC%20II.pdf#page=59',
        'additional_sources' => ['https://tesda.gov.ph/Downloadables/TR%20Plumbing%20NC%20III.pdf#page=73'],
    ],
    'Carpentry' => [
        'nc' => ['II' => ['carpentry']],
        'coc' => ['Fabricate, install and remove of wooden formworks' => ['carpentry']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR_Carpentry%20NC%20II.pdf#page=5',
        'additional_sources' => ['https://tesda.gov.ph/Downloadables/TR_Carpentry%20NC%20II.pdf#page=150'],
    ],
    'Electrical Installation and Maintenance' => [
        'nc' => ['II' => ['electrical']],
        'source' => 'https://tesda.gov.ph/Downloadables/TRs/TR-Electrical%20Installation%20and%20Maintenance%20NC%20II.pdf#page=5',
    ],
    'Computer Systems Servicing' => [
        'nc' => ['II' => ['computer-services']],
        'coc' => [
            'Install and configure computer systems' => ['computer-services'],
            'Set up computer networks' => ['computer-services'],
            'Set up computer servers' => ['computer-services'],
            'Maintain and repair computer systems and networks' => ['computer-services'],
        ],
        'source' => 'https://tesda.gov.ph/Downloadables/TR%20Computer%20Systems%20Servicing%20NC%20II%20.pdf#page=3',
    ],
    'Domestic Work' => [
        'nc' => ['II' => ['cleaning', 'cooking-food-preparation']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR%20Domestic%20Work%20NC%20II.pdf#page=107',
    ],
    'Housekeeping' => [
        'nc' => ['II' => ['cleaning']],
        'coc' => ['Cleaning public areas' => ['cleaning']],
        'source' => 'https://www.tesda.gov.ph/Downloadables/TRs/TR%20Housekeeping%20NC%20II.pdf#page=64',
    ],
    'Masonry' => [
        'nc' => ['II' => ['masonry']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR%20-%20Masonry%20NC%20II.pdf#page=3',
    ],
    'Construction Painting' => [
        'nc' => ['II' => ['painting']],
        'source' => 'https://tesda.gov.ph/Downloadables/TRs/TR-CONSTRUCTION%20PAINTING%20NC%20II.pdf#page=52',
    ],
    'RAC Servicing (DomRAC)' => [
        'nc' => ['II' => ['aircon-services']],
        'source' => 'https://tesda.gov.ph/Downloadables/TRs/TR_RACServicing%28DomRAC%29NCII%20-%20ver3.pdf#page=5',
    ],
    'Electronic Products Assembly and Servicing' => [
        'nc' => ['II' => ['appliance-repair']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR-Electronic%20Products%20Assembly%20and%20Servicing%20NC%20II.pdf#page=3',
    ],
    'Automotive Servicing' => [
        'nc' => ['II' => ['automotive-services']],
        'source' => 'https://www.tesda.gov.ph/Downloadables/TR%20-%20Automotive%20Servicing%20NC%20II.pdf#page=3',
    ],
    'Food Production (Bread and Patisserie)' => [
        'nc' => ['II' => ['baking-pastry']],
        'source' => 'https://www.tesda.gov.ph/Downloadables/TRs/TR%20-%20Food%20Production%20%28Bread%20and%20Patisserie%29%20NC%20II%20%20-%20CSDD%20QSO.pdf#page=5',
    ],
    'Bread and Pastry Production' => [
        'nc' => ['II' => ['baking-pastry']],
        'source' => 'https://twc.tesda.gov.ph/course?courseID=12',
    ],
    'Dressmaking' => [
        'nc' => ['II' => ['tailoring']],
        'source' => 'https://twc.tesda.gov.ph/program?courseID=4',
    ],
    'Cookery' => [
        'nc' => ['II' => ['cooking-food-preparation']],
        'source' => 'https://twc.tesda.gov.ph/program?courseID=3',
    ],
    'Food and Beverage Services' => [
        'nc' => ['II' => ['event-setup-food-service']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR%20Food%20and%20Beverage%20Services%20NC%20II.pdf#page=38',
    ],
    'Bartending' => [
        'nc' => ['II' => ['bartending']],
        'source' => 'https://tesda.gov.ph/Downloadables/TRs/TR%20Bartending%20NC%20II.pdf#page=3',
    ],
    'Massage Therapy' => [
        'nc' => ['II' => ['wellness-massage']],
        'source' => 'https://tesda.gov.ph/Downloadables/TR%20Massage%20Therapy%20NC%20II.pdf#page=5',
    ],
    'Hairdressing' => [
        'nc' => ['II' => ['hair-beauty']],
        'coc' => ['Perform haircut' => ['hair-beauty']],
        'source' => 'https://www.tesda.gov.ph/Downloadables/Hairdressing%20NC%20II%20-%20COC%204.pdf#page=1',
    ],
];
