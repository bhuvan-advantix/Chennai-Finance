import { AgGridReact } from 'ag-grid-react'; // React Data Grid Component
import type { ColDef } from 'ag-grid-community';
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

interface DataGridProps {
    rowData: any[];
    colDefs: ColDef[];
    height?: string;
}

export const DataGrid = ({ rowData, colDefs, height = "500px" }: DataGridProps) => {
    return (
        // wrapping container with theme & size
        <div
            className="ag-theme-quartz" // applying the grid theme
            style={{ height: height }} // the grid will fill the size of the parent container
        >
            <AgGridReact
                rowData={rowData}
                columnDefs={colDefs}
                pagination={true}
                paginationPageSize={100}
                paginationPageSizeSelector={[100, 200, 500]}
            />
        </div>
    );
}
